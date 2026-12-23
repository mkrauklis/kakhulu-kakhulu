--[[
	ShopUI -- the skin shop, opened via the lobby kiosk's ProximityPrompt
	(LobbyBuilder.server.lua's "ShopKiosk"). Two tabs:
	  - Shop: roll a random hazmat or monster skin for 50 currency each,
	    weighted by rarity (odds shown live, computed from whatever the
	    server says is currently available -- a Christmas skin quietly
	    drops out of these odds once it expires).
	  - Wardrobe: equip any already-owned hazmat/monster skin, free.

	Built entirely at runtime -- no pre-made GUI objects needed.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local player = Players.LocalPlayer
local playerGui = player:WaitForChild("PlayerGui")

local remotes = ReplicatedStorage:WaitForChild("Remotes")
local shopDataRequest = remotes:WaitForChild("ShopDataRequest")
local rollSkinRemote = remotes:WaitForChild("RollSkin")
local equipSkin = remotes:WaitForChild("EquipSkin")
local rollMonsterSkinRemote = remotes:WaitForChild("RollMonsterSkin")
local equipMonsterSkin = remotes:WaitForChild("EquipMonsterSkin")
local currencyChanged = remotes:WaitForChild("CurrencyChanged")

local screenGui = Instance.new("ScreenGui")
screenGui.Name = "ShopGui"
screenGui.ResetOnSpawn = false
screenGui.Parent = playerGui

-- Always-visible currency readout, top-right.
local currencyLabel = Instance.new("TextLabel")
currencyLabel.Size = UDim2.new(0, 170, 0, 36)
currencyLabel.Position = UDim2.new(1, -180, 0, 10)
currencyLabel.BackgroundColor3 = Color3.fromRGB(20, 20, 25)
currencyLabel.BackgroundTransparency = 0.25
currencyLabel.Font = Enum.Font.GothamBold
currencyLabel.TextSize = 18
currencyLabel.TextColor3 = Color3.fromRGB(255, 220, 80)
currencyLabel.Text = "0 Currency"
currencyLabel.Parent = screenGui

currencyChanged.OnClientEvent:Connect(function(amount)
	currencyLabel.Text = tostring(amount) .. " Currency"
end)

-- Main shop window, hidden until the kiosk prompt is triggered.
local shopFrame = Instance.new("Frame")
shopFrame.Size = UDim2.new(0, 560, 0, 480)
shopFrame.Position = UDim2.new(0.5, -280, 0.5, -240)
shopFrame.BackgroundColor3 = Color3.fromRGB(25, 25, 30)
shopFrame.Visible = false
shopFrame.Parent = screenGui

local closeButton = Instance.new("TextButton")
closeButton.Size = UDim2.new(0, 30, 0, 30)
closeButton.Position = UDim2.new(1, -36, 0, 6)
closeButton.Text = "X"
closeButton.Font = Enum.Font.GothamBold
closeButton.TextSize = 18
closeButton.BackgroundColor3 = Color3.fromRGB(180, 40, 40)
closeButton.TextColor3 = Color3.new(1, 1, 1)
closeButton.Parent = shopFrame

local title = Instance.new("TextLabel")
title.Size = UDim2.new(1, -40, 0, 36)
title.Position = UDim2.new(0, 10, 0, 6)
title.BackgroundTransparency = 1
title.Font = Enum.Font.GothamBold
title.TextSize = 22
title.TextColor3 = Color3.new(1, 1, 1)
title.TextXAlignment = Enum.TextXAlignment.Left
title.Text = "Skin Shop"
title.Parent = shopFrame

local function makeTabButton(text, xOffset)
	local b = Instance.new("TextButton")
	b.Size = UDim2.new(0, 110, 0, 28)
	b.Position = UDim2.new(0, xOffset, 0, 44)
	b.Font = Enum.Font.GothamBold
	b.TextSize = 16
	b.TextColor3 = Color3.new(1, 1, 1)
	b.Text = text
	b.Parent = shopFrame
	return b
end

local tabShopButton = makeTabButton("Shop", 10)
local tabWardrobeButton = makeTabButton("Wardrobe", 126)

local shopContent = Instance.new("ScrollingFrame")
shopContent.Size = UDim2.new(1, -20, 1, -90)
shopContent.Position = UDim2.new(0, 10, 0, 80)
shopContent.BackgroundTransparency = 1
shopContent.BorderSizePixel = 0
shopContent.ScrollBarThickness = 6
shopContent.AutomaticCanvasSize = Enum.AutomaticSize.Y
shopContent.CanvasSize = UDim2.new(0, 0, 0, 0)
shopContent.Parent = shopFrame

local wardrobeContent = Instance.new("ScrollingFrame")
wardrobeContent.Size = shopContent.Size
wardrobeContent.Position = shopContent.Position
wardrobeContent.BackgroundTransparency = 1
wardrobeContent.BorderSizePixel = 0
wardrobeContent.ScrollBarThickness = 6
wardrobeContent.AutomaticCanvasSize = Enum.AutomaticSize.Y
wardrobeContent.CanvasSize = UDim2.new(0, 0, 0, 0)
wardrobeContent.Visible = false
wardrobeContent.Parent = shopFrame

local shopLayout = Instance.new("UIListLayout")
shopLayout.Name = "Layout"
shopLayout.SortOrder = Enum.SortOrder.LayoutOrder
shopLayout.Padding = UDim.new(0, 8)
shopLayout.Parent = shopContent

local wardrobeLayout = Instance.new("UIListLayout")
wardrobeLayout.Name = "Layout"
wardrobeLayout.SortOrder = Enum.SortOrder.LayoutOrder
wardrobeLayout.Padding = UDim.new(0, 6)
wardrobeLayout.Parent = wardrobeContent

local function setTab(which)
	shopContent.Visible = which == "shop"
	wardrobeContent.Visible = which == "wardrobe"
	tabShopButton.BackgroundColor3 = which == "shop" and Color3.fromRGB(60, 110, 200) or Color3.fromRGB(80, 80, 90)
	tabWardrobeButton.BackgroundColor3 = which == "wardrobe" and Color3.fromRGB(60, 110, 200) or Color3.fromRGB(80, 80, 90)
end
setTab("shop")
tabShopButton.MouseButton1Click:Connect(function() setTab("shop") end)
tabWardrobeButton.MouseButton1Click:Connect(function() setTab("wardrobe") end)
closeButton.MouseButton1Click:Connect(function()
	shopFrame.Visible = false
end)

-- ===== Shop tab: roll buttons + live odds =====

local function buildOddsText(definitions, serverNow)
	local total = 0
	for _, def in ipairs(definitions) do
		if not def.expiresAt or serverNow < def.expiresAt then
			total += def.weight
		end
	end
	local lines = {}
	for _, def in ipairs(definitions) do
		if not def.expiresAt or serverNow < def.expiresAt then
			local pct = total > 0 and (def.weight / total * 100) or 0
			local tag = def.seasonal and "  [Holiday]" or ""
			table.insert(lines, string.format("%s (%s): %.1f%%%s", def.name, def.rarity, pct, tag))
		end
	end
	return table.concat(lines, "\n")
end

local function buildRollSection(order, header, buttonText, buttonColor)
	local label = Instance.new("TextLabel")
	label.Size = UDim2.new(1, 0, 0, 20)
	label.LayoutOrder = order
	label.BackgroundTransparency = 1
	label.Font = Enum.Font.GothamBold
	label.TextSize = 18
	label.TextColor3 = Color3.new(1, 1, 1)
	label.TextXAlignment = Enum.TextXAlignment.Left
	label.Text = header
	label.Parent = shopContent

	local odds = Instance.new("TextLabel")
	odds.Size = UDim2.new(1, 0, 0, 130)
	odds.LayoutOrder = order + 1
	odds.BackgroundTransparency = 1
	odds.Font = Enum.Font.Gotham
	odds.TextSize = 14
	odds.TextColor3 = Color3.fromRGB(205, 205, 210)
	odds.TextXAlignment = Enum.TextXAlignment.Left
	odds.TextYAlignment = Enum.TextYAlignment.Top
	odds.Text = ""
	odds.Parent = shopContent

	local rollButton = Instance.new("TextButton")
	rollButton.Size = UDim2.new(0, 230, 0, 36)
	rollButton.LayoutOrder = order + 2
	rollButton.Font = Enum.Font.GothamBold
	rollButton.TextSize = 16
	rollButton.Text = buttonText
	rollButton.BackgroundColor3 = buttonColor
	rollButton.TextColor3 = Color3.new(1, 1, 1)
	rollButton.Parent = shopContent

	local result = Instance.new("TextLabel")
	result.Size = UDim2.new(1, 0, 0, 24)
	result.LayoutOrder = order + 3
	result.BackgroundTransparency = 1
	result.Font = Enum.Font.GothamBold
	result.TextSize = 16
	result.TextColor3 = Color3.fromRGB(120, 230, 140)
	result.Text = ""
	result.Parent = shopContent

	return odds, rollButton, result
end

local hazmatOdds, hazmatRollButton, hazmatResult = buildRollSection(1, "Hazmat Skins", "Roll Hazmat Skin (50)", Color3.fromRGB(230, 180, 40))
local monsterOdds, monsterRollButton, monsterResult = buildRollSection(10, "Monster Skins", "Roll Monster Skin (50)", Color3.fromRGB(150, 60, 200))

-- ===== Wardrobe tab: equip grids =====

local function clearWardrobe()
	for _, child in ipairs(wardrobeContent:GetChildren()) do
		if child.Name ~= "Layout" then
			child:Destroy()
		end
	end
end

local function buildWardrobeSection(sectionTitle, definitions, owned, equippedId, onEquip, orderStart)
	local header = Instance.new("TextLabel")
	header.Size = UDim2.new(1, 0, 0, 22)
	header.LayoutOrder = orderStart
	header.BackgroundTransparency = 1
	header.Font = Enum.Font.GothamBold
	header.TextSize = 16
	header.TextColor3 = Color3.new(1, 1, 1)
	header.TextXAlignment = Enum.TextXAlignment.Left
	header.Text = sectionTitle
	header.Parent = wardrobeContent

	for i, def in ipairs(definitions) do
		local isOwned = owned[def.id] == true
		local isEquipped = equippedId == def.id

		local row = Instance.new("TextButton")
		row.Size = UDim2.new(1, 0, 0, 30)
		row.LayoutOrder = orderStart + i
		row.AutoButtonColor = isOwned
		row.BackgroundColor3 = isEquipped and Color3.fromRGB(60, 160, 90)
			or (isOwned and Color3.fromRGB(50, 50, 58) or Color3.fromRGB(35, 35, 40))
		row.TextColor3 = isOwned and Color3.new(1, 1, 1) or Color3.fromRGB(120, 120, 125)
		row.Font = Enum.Font.Gotham
		row.TextSize = 14
		row.TextXAlignment = Enum.TextXAlignment.Left
		local suffix = isEquipped and "  [Equipped]" or (isOwned and "  [Equip]" or "  [Locked]")
		row.Text = "  " .. def.name .. " (" .. def.rarity .. ")" .. suffix
		row.Parent = wardrobeContent

		if isOwned and not isEquipped then
			row.MouseButton1Click:Connect(function()
				onEquip(def.id)
			end)
		end
	end
end

local function refreshShopData()
	local data = shopDataRequest:InvokeServer()
	if not data then return end

	currencyLabel.Text = tostring(data.currency) .. " Currency"
	hazmatOdds.Text = buildOddsText(data.skins, data.serverTime)
	monsterOdds.Text = buildOddsText(data.monsterSkins, data.serverTime)

	clearWardrobe()
	buildWardrobeSection("Hazmat Skins", data.skins, data.owned, data.equipped, function(skinId)
		equipSkin:FireServer(skinId)
		task.wait(0.2)
		refreshShopData()
	end, 1)
	buildWardrobeSection("Monster Skins", data.monsterSkins, data.ownedMonster, data.equippedMonster, function(skinId)
		equipMonsterSkin:FireServer(skinId)
		task.wait(0.2)
		refreshShopData()
	end, 100)
end

hazmatRollButton.MouseButton1Click:Connect(function()
	hazmatResult.Text = "Rolling..."
	local result = rollSkinRemote:InvokeServer()
	if result and result.success then
		hazmatResult.Text = string.format("Got: %s (%s)%s", result.name, result.rarity, result.duplicate and " -- already owned" or "")
	else
		hazmatResult.Text = "Can't roll: " .. tostring(result and result.reason or "unknown")
	end
	refreshShopData()
end)

monsterRollButton.MouseButton1Click:Connect(function()
	monsterResult.Text = "Rolling..."
	local result = rollMonsterSkinRemote:InvokeServer()
	if result and result.success then
		monsterResult.Text = string.format("Got: %s (%s)%s", result.name, result.rarity, result.duplicate and " -- already owned" or "")
	else
		monsterResult.Text = "Can't roll: " .. tostring(result and result.reason or "unknown")
	end
	refreshShopData()
end)

-- Open the shop from the lobby kiosk's ProximityPrompt.
task.spawn(function()
	local lobbyFolder = workspace:WaitForChild("Lobby")
	local kiosk = lobbyFolder:WaitForChild("ShopKiosk")
	local prompt = kiosk:WaitForChild("ShopPrompt")
	prompt.Triggered:Connect(function(triggeringPlayer)
		if triggeringPlayer == player then
			shopFrame.Visible = true
			setTab("shop")
			refreshShopData()
		end
	end)
end)
