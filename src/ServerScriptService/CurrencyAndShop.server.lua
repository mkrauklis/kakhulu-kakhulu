--[[
	CurrencyAndShop -- per-player currency (DataStore-backed, survives
	across sessions) plus the hazmat-suit and monster skins it buys.

	Neither skin pool is picked directly: paying ROLL_PRICE rolls one
	random skin from that pool, weighted by rarity. Equipping an
	already-owned skin happens separately (no cost, no re-roll) from the
	Wardrobe tab of the shop UI.

	A handful of skins in each pool are Christmas event skins
	(`seasonal = true, expiresAt = <timestamp>`): once unlocked they're
	owned forever, but `isAvailable()` below drops them from the roll
	pool after that date, so they stop being obtainable without taking
	them away from anyone who already has one.

	Exposes itself as `_G.CurrencyService` for GameManager.server.lua to
	award round-end currency, and for the appearance scripts to look up
	what's currently equipped -- see the note at the bottom about why
	`_G` is safe here (only ever touched from inside callbacks, never at
	a script's top level, so load order between ServerScriptService
	scripts doesn't matter).
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local DataStoreService = game:GetService("DataStoreService")

local remotes = ReplicatedStorage:WaitForChild("Remotes")
local currencyChanged = remotes:WaitForChild("CurrencyChanged")
local rollSkinRemote = remotes:WaitForChild("RollSkin")
local equipSkin = remotes:WaitForChild("EquipSkin")
local rollMonsterSkinRemote = remotes:WaitForChild("RollMonsterSkin")
local equipMonsterSkin = remotes:WaitForChild("EquipMonsterSkin")
local shopDataRequest = remotes:WaitForChild("ShopDataRequest")

local store = DataStoreService:GetDataStore("KakhuluSurvival_PlayerData_v1")

local ROLL_PRICE = 50

-- Interpreted as UTC by Roblox's os.time(table).
local CHRISTMAS_CUTOFF = os.time({ year = 2027, month = 1, day = 5, hour = 0, min = 0, sec = 0 })

-- One hazmat skin per rarity tier, for now, plus 2 Christmas event skins.
-- `weight` is a plain relative weight (they don't need to add up to 100 --
-- a roll picks a point in [0, pool's total weight) and walks the
-- cumulative sum).
local SKIN_DEFINITIONS = {
	{ id = "usual", name = "Usual Hazmat", rarity = "Usual", color = Color3.fromRGB(235, 200, 40), weight = 30 },
	{ id = "unusual", name = "Unusual Hazmat", rarity = "Unusual", color = Color3.fromRGB(60, 170, 90), weight = 20 },
	{ id = "interesting", name = "Interesting Hazmat", rarity = "Interesting", color = Color3.fromRGB(50, 110, 210), weight = 15 },
	{ id = "fascinating", name = "Fascinating Hazmat", rarity = "Fascinating", color = Color3.fromRGB(150, 60, 200), weight = 10 },
	{ id = "magnificent", name = "Magnificent Hazmat", rarity = "Magnificent", color = Color3.fromRGB(230, 140, 20), weight = 5 },
	{ id = "immaculate", name = "Immaculate Hazmat", rarity = "Immaculate", color = Color3.fromRGB(245, 245, 250), weight = 2.5 },
	{
		id = "santa_hazmat", name = "Santa Hazmat", rarity = "Fascinating", weight = 10,
		color = Color3.fromRGB(185, 25, 30), hat = "santa",
		seasonal = true, expiresAt = CHRISTMAS_CUTOFF,
	},
	{
		id = "elf_hazmat", name = "Elf Hazmat", rarity = "Interesting", weight = 15,
		color = Color3.fromRGB(25, 130, 60), hat = "elf",
		seasonal = true, expiresAt = CHRISTMAS_CUTOFF,
	},
}
local SKIN_BY_ID = {}
for _, def in ipairs(SKIN_DEFINITIONS) do
	SKIN_BY_ID[def.id] = def
end

local function isAvailable(def)
	return not def.expiresAt or os.time() < def.expiresAt
end

-- Rolls from any weighted-definition pool, skipping expired seasonal
-- entries. Shared by both the hazmat and monster roll handlers below.
local function rollFromPool(definitions)
	local pool = {}
	local totalWeight = 0
	for _, def in ipairs(definitions) do
		if isAvailable(def) then
			table.insert(pool, def)
			totalWeight += def.weight
		end
	end
	if #pool == 0 then return nil end
	local roll = math.random() * totalWeight
	local cumulative = 0
	for _, def in ipairs(pool) do
		cumulative += def.weight
		if roll <= cumulative then
			return def
		end
	end
	return pool[#pool]
end

local cache = {} -- [userId] = { currency, ownedSkins, equippedSkin, ownedMonsterSkins, equippedMonsterSkin }

local function loadData(player)
	local key = "Player_" .. player.UserId
	local ok, result = pcall(function()
		return store:GetAsync(key)
	end)
	local data
	if ok and result then
		data = result
	else
		data = {}
	end
	data.currency = data.currency or 0
	data.ownedSkins = data.ownedSkins or {}
	data.ownedSkins["usual"] = true -- everyone starts with the free base hazmat skin
	data.equippedSkin = data.equippedSkin or "usual"
	data.ownedMonsterSkins = data.ownedMonsterSkins or {}
	data.ownedMonsterSkins["wretch"] = true -- everyone starts with the free base monster skin
	data.equippedMonsterSkin = data.equippedMonsterSkin or "wretch"
	cache[player.UserId] = data
	currencyChanged:FireClient(player, data.currency)
	return data
end

local function saveData(player)
	local data = cache[player.UserId]
	if not data then return end
	local key = "Player_" .. player.UserId
	pcall(function()
		store:SetAsync(key, data)
	end)
end

local CurrencyService = {}

function CurrencyService.Get(player)
	return cache[player.UserId]
end

function CurrencyService.AddCurrency(player, amount)
	local data = cache[player.UserId]
	if not data then return end
	data.currency += amount
	currencyChanged:FireClient(player, data.currency)
end

function CurrencyService.GetEquippedSkinDef(player)
	local data = cache[player.UserId]
	local id = data and data.equippedSkin or "usual"
	return SKIN_BY_ID[id] or SKIN_BY_ID["usual"]
end

function CurrencyService.GetEquippedMonsterSkin(player)
	local data = cache[player.UserId]
	return data and data.equippedMonsterSkin or "wretch"
end

Players.PlayerAdded:Connect(loadData)
Players.PlayerRemoving:Connect(saveData)
game:BindToClose(function()
	for _, player in ipairs(Players:GetPlayers()) do
		saveData(player)
	end
end)

rollSkinRemote.OnServerInvoke = function(player)
	local data = cache[player.UserId]
	if not data then return { success = false, reason = "not_loaded" } end
	if data.currency < ROLL_PRICE then return { success = false, reason = "insufficient_currency" } end

	local def = rollFromPool(SKIN_DEFINITIONS)
	if not def then return { success = false, reason = "no_skins_available" } end

	data.currency -= ROLL_PRICE
	currencyChanged:FireClient(player, data.currency)

	local duplicate = data.ownedSkins[def.id] == true
	data.ownedSkins[def.id] = true

	return { success = true, skinId = def.id, name = def.name, rarity = def.rarity, duplicate = duplicate }
end

equipSkin.OnServerEvent:Connect(function(player, skinId)
	local def = SKIN_BY_ID[skinId]
	local data = cache[player.UserId]
	if not def or not data then return end
	if not data.ownedSkins[skinId] then return end -- can't equip what you haven't unlocked
	data.equippedSkin = skinId

	-- Re-apply immediately if the character already exists (the wardrobe
	-- is meant to be usable in the lobby between rounds).
	local character = player.Character
	local appearance = _G.HazmatAppearance
	if character and appearance then
		appearance.Apply(character, def)
	end
end)

rollMonsterSkinRemote.OnServerInvoke = function(player)
	local data = cache[player.UserId]
	if not data then return { success = false, reason = "not_loaded" } end
	if data.currency < ROLL_PRICE then return { success = false, reason = "insufficient_currency" } end

	local monsterAppearance = _G.MonsterAppearance
	local definitions = monsterAppearance and monsterAppearance.Definitions
	if not definitions then return { success = false, reason = "not_ready" } end

	local def = rollFromPool(definitions)
	if not def then return { success = false, reason = "no_skins_available" } end

	data.currency -= ROLL_PRICE
	currencyChanged:FireClient(player, data.currency)

	local duplicate = data.ownedMonsterSkins[def.id] == true
	data.ownedMonsterSkins[def.id] = true

	return { success = true, skinId = def.id, name = def.name, rarity = def.rarity, duplicate = duplicate }
end

equipMonsterSkin.OnServerEvent:Connect(function(player, skinId)
	local data = cache[player.UserId]
	local monsterAppearance = _G.MonsterAppearance
	local def = monsterAppearance and monsterAppearance.ByID[skinId]
	if not data or not def then return end
	if not data.ownedMonsterSkins[skinId] then return end -- can't equip what you haven't unlocked
	data.equippedMonsterSkin = skinId
	-- Not re-applied immediately: it only matters next time this player
	-- is chosen as the monster, which GameManager looks up fresh.
end)

shopDataRequest.OnServerInvoke = function(player)
	local data = cache[player.UserId]
	if not data then return nil end
	local monsterAppearance = _G.MonsterAppearance
	return {
		currency = data.currency,
		owned = data.ownedSkins,
		equipped = data.equippedSkin,
		skins = SKIN_DEFINITIONS,
		ownedMonster = data.ownedMonsterSkins,
		equippedMonster = data.equippedMonsterSkin,
		monsterSkins = (monsterAppearance and monsterAppearance.Definitions) or {},
		rollPrice = ROLL_PRICE,
		serverTime = os.time(),
	}
end

-- Shared cross-script access. Only ever read from inside a callback
-- (never at a script's top level), so it doesn't matter which
-- ServerScriptService script finishes running first.
_G.CurrencyService = CurrencyService
