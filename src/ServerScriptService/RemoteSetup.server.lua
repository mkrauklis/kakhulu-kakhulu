--[[
	RemoteSetup -- creates every RemoteEvent/RemoteFunction the game needs
	under ReplicatedStorage.Remotes, idempotently.

	This runs first in spirit, but every other script actually waits for
	these with WaitForChild rather than assuming this one has already run
	-- Scripts under ServerScriptService all start at roughly the same
	time with no guaranteed order, so WaitForChild is what actually makes
	this safe regardless of execution order.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local remotes = ReplicatedStorage:FindFirstChild("Remotes")
if not remotes then
	remotes = Instance.new("Folder")
	remotes.Name = "Remotes"
	remotes.Parent = ReplicatedStorage
end

local function ensure(name, className)
	local inst = remotes:FindFirstChild(name)
	if not inst then
		inst = Instance.new(className)
		inst.Name = name
		inst.Parent = remotes
	end
	return inst
end

ensure("RoundStateChanged", "RemoteEvent") -- server -> all clients: {kind, data}, drives the match HUD
ensure("CurrencyChanged", "RemoteEvent") -- server -> one client: newAmount
ensure("RollSkin", "RemoteFunction") -- client -> server: () -> { success, reason?, skinId?, rarity?, name?, duplicate? } -- spends currency, rolls a random hazmat skin by rarity weight
ensure("EquipSkin", "RemoteEvent") -- client -> server: skinId -- equips an owned hazmat skin
ensure("RollMonsterSkin", "RemoteFunction") -- client -> server: () -> same shape as RollSkin -- rolls a random monster skin
ensure("EquipMonsterSkin", "RemoteEvent") -- client -> server: skinId -- equips an owned monster skin (worn next time you're picked as the monster)
ensure("ShopDataRequest", "RemoteFunction") -- client -> server: () -> { currency, owned, equipped, skins, ownedMonster, equippedMonster, monsterSkins, rollPrice }
