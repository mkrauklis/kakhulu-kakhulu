--[[
	MonsterAppearance -- the monster-role skins, applied to whichever real
	player GameManager picks as the monster each round and reverted back
	to their normal hazmat look once the round ends.

	Like HazmatAppearance, there's no custom mesh a script can create, so
	each skin is built from body-scale changes (Humanoid's BodyHeightScale/
	BodyWidthScale/BodyDepthScale NumberValues), a color/material tint, a
	glowing-eye accessory, and (for antlered/horned skins) a pair of
	welded head spikes -- all primitive parts standing in for the real
	creature silhouette.

	2 of the 6 are Christmas event skins (`seasonal = true`): still
	ownable/equippable forever once unlocked, but removed from new rolls
	after `expiresAt` -- CurrencyAndShop.server.lua's roll logic is what
	actually enforces that; this file just carries the `expiresAt` field.

	Exposes `_G.MonsterAppearance.Apply(character, skinId)` and
	`.Revert(character)` for GameManager to call, plus `.Definitions` /
	`.ByID` for CurrencyAndShop's roll/shop-data logic.
]]

local BODY_PART_NAMES = {
	"UpperTorso", "LowerTorso",
	"LeftUpperArm", "LeftLowerArm", "LeftHand",
	"RightUpperArm", "RightLowerArm", "RightHand",
	"LeftUpperLeg", "LeftLowerLeg", "LeftFoot",
	"RightUpperLeg", "RightLowerLeg", "RightFoot",
	"Torso", "Left Arm", "Right Arm", "Left Leg", "Right Leg",
}
local BODY_PART_SET = {}
for _, n in ipairs(BODY_PART_NAMES) do
	BODY_PART_SET[n] = true
end

-- Interpreted as UTC by Roblox's os.time(table) -- the roll pool simply
-- stops offering a skin once os.time() passes its expiresAt.
local CHRISTMAS_CUTOFF = os.time({ year = 2027, month = 1, day = 5, hour = 0, min = 0, sec = 0 })

local MONSTER_SKIN_DEFINITIONS = {
	{
		-- The starter/free monster skin: a gaunt, skull-faced creature
		-- with an oversized head and a gaping tooth-filled mouth.
		id = "wretch", name = "The Wretch", rarity = "Usual", weight = 30,
		color = Color3.fromRGB(190, 185, 170), material = Enum.Material.SmoothPlastic,
		heightScale = 1.3, widthScale = 0.75, headScale = 1.4,
		eyeColor = Color3.fromRGB(10, 10, 10),
		accessory = "gaping_mouth",
	},
	{
		id = "husk", name = "The Husk", rarity = "Unusual", weight = 20,
		color = Color3.fromRGB(222, 212, 198), material = Enum.Material.SmoothPlastic,
		heightScale = 1.3, widthScale = 0.7,
		eyeColor = Color3.fromRGB(15, 15, 15),
		accessory = nil,
	},
	{
		id = "xenohunter", name = "Xenohunter", rarity = "Interesting", weight = 15,
		color = Color3.fromRGB(16, 16, 20), material = Enum.Material.Metal,
		heightScale = 1.25, widthScale = 0.85,
		eyeColor = Color3.fromRGB(60, 230, 210),
		accessory = "head_crest",
	},
	-- Christmas event skins -- gone from the roll pool after Jan 5, kept
	-- forever by anyone who already unlocked one.
	{
		id = "krampus", name = "Krampus", rarity = "Interesting", weight = 15,
		color = Color3.fromRGB(48, 38, 32), material = Enum.Material.Fabric,
		heightScale = 1.3, widthScale = 0.9,
		eyeColor = Color3.fromRGB(220, 30, 30),
		accessory = "antlers", accessoryColor = Color3.fromRGB(30, 25, 20),
		seasonal = true, expiresAt = CHRISTMAS_CUTOFF,
	},
	{
		id = "yule_husk", name = "Yule Husk", rarity = "Unusual", weight = 20,
		color = Color3.fromRGB(210, 225, 235), material = Enum.Material.Ice,
		heightScale = 1.35, widthScale = 0.7,
		eyeColor = Color3.fromRGB(80, 200, 230),
		accessory = "antlers", accessoryColor = Color3.fromRGB(225, 235, 240),
		seasonal = true, expiresAt = CHRISTMAS_CUTOFF,
	},
}
local MONSTER_SKIN_BY_ID = {}
for _, def in ipairs(MONSTER_SKIN_DEFINITIONS) do
	MONSTER_SKIN_BY_ID[def.id] = def
end

local MonsterAppearance = {}
MonsterAppearance.Definitions = MONSTER_SKIN_DEFINITIONS
MonsterAppearance.ByID = MONSTER_SKIN_BY_ID

local function setScale(humanoid, name, value)
	local scale = humanoid:FindFirstChild(name)
	if scale then scale.Value = value end
end

local function getScale(humanoid, name)
	local scale = humanoid:FindFirstChild(name)
	return scale and scale.Value or 1
end

local function clearMonsterAccessories(character)
	for _, inst in ipairs(character:GetChildren()) do
		if inst.Name == "MonsterAccessory" then
			inst:Destroy()
		end
	end
end

local function weldToHead(part, head, character)
	part.Name = "MonsterAccessory"
	part.CanCollide = false
	part.Massless = true
	part.Parent = character
	local weld = Instance.new("WeldConstraint")
	weld.Part0 = part
	weld.Part1 = head
	weld.Parent = part
end

local function addEyeGlow(head, character, color)
	for _, side in ipairs({ -1, 1 }) do
		local eye = Instance.new("Part")
		eye.Size = Vector3.new(0.2, 0.2, 0.2)
		eye.Shape = Enum.PartType.Ball
		eye.Color = color
		eye.Material = Enum.Material.Neon
		eye.CFrame = head.CFrame * CFrame.new(side * 0.3, 0.05, -0.5)
		weldToHead(eye, head, character)

		local light = Instance.new("PointLight")
		light.Color = color
		light.Range = 10
		light.Brightness = 2
		light.Parent = eye
	end
end

local function addAntlers(head, character, color)
	for _, side in ipairs({ -1, 1 }) do
		local antler = Instance.new("Part")
		antler.Size = Vector3.new(0.3, 1.6, 0.3)
		antler.Color = color
		antler.Material = Enum.Material.Wood
		antler.CFrame = head.CFrame * CFrame.new(side * 0.4, 0.9, 0) * CFrame.Angles(math.rad(side * 20), 0, 0)
		weldToHead(antler, head, character)
	end
end

local function addHeadCrest(head, character, color)
	local crest = Instance.new("Part")
	crest.Size = Vector3.new(0.5, 1.4, 0.8)
	crest.Color = color
	crest.Material = Enum.Material.Metal
	crest.CFrame = head.CFrame * CFrame.new(0, 0.9, 0.1)
	weldToHead(crest, head, character)
end

local function addGapingMouth(head, character)
	local mouth = Instance.new("Part")
	mouth.Size = Vector3.new(0.55, 0.4, 0.2)
	mouth.Color = Color3.fromRGB(12, 10, 10)
	mouth.Material = Enum.Material.SmoothPlastic
	mouth.CFrame = head.CFrame * CFrame.new(0, -0.35, -0.5)
	weldToHead(mouth, head, character)
end

function MonsterAppearance.Apply(character, skinId)
	local def = MONSTER_SKIN_BY_ID[skinId] or MONSTER_SKIN_DEFINITIONS[1]
	local humanoid = character:FindFirstChildOfClass("Humanoid")
	if not humanoid then return end

	if character:GetAttribute("OrigHeightScale") == nil then
		character:SetAttribute("OrigHeightScale", getScale(humanoid, "BodyHeightScale"))
		character:SetAttribute("OrigWidthScale", getScale(humanoid, "BodyWidthScale"))
		character:SetAttribute("OrigDepthScale", getScale(humanoid, "BodyDepthScale"))
		character:SetAttribute("OrigHeadScale", getScale(humanoid, "HeadScale"))
	end

	for _, inst in ipairs(character:GetChildren()) do
		if inst:IsA("Shirt") or inst:IsA("Pants") or inst:IsA("ShirtGraphic") then
			inst:Destroy()
		end
	end

	for _, part in ipairs(character:GetDescendants()) do
		if part:IsA("BasePart") and BODY_PART_SET[part.Name] then
			part.Color = def.color
			part.Material = def.material
		end
	end

	setScale(humanoid, "BodyHeightScale", def.heightScale)
	setScale(humanoid, "BodyWidthScale", def.widthScale)
	setScale(humanoid, "BodyDepthScale", def.widthScale)
	if def.headScale then
		setScale(humanoid, "HeadScale", def.headScale)
	end

	clearMonsterAccessories(character)

	local head = character:FindFirstChild("Head")
	if head then
		head.Color = def.color
		head.Material = def.material

		local accessoryColor = def.accessoryColor or def.color
		if def.accessory == "antlers" then
			addAntlers(head, character, accessoryColor)
		elseif def.accessory == "head_crest" then
			addHeadCrest(head, character, accessoryColor)
		elseif def.accessory == "gaping_mouth" then
			addGapingMouth(head, character)
		end
		addEyeGlow(head, character, def.eyeColor)
	end
end

function MonsterAppearance.Revert(character)
	local humanoid = character:FindFirstChildOfClass("Humanoid")
	if humanoid then
		setScale(humanoid, "BodyHeightScale", character:GetAttribute("OrigHeightScale") or 1)
		setScale(humanoid, "BodyWidthScale", character:GetAttribute("OrigWidthScale") or 1)
		setScale(humanoid, "BodyDepthScale", character:GetAttribute("OrigDepthScale") or 1)
		setScale(humanoid, "HeadScale", character:GetAttribute("OrigHeadScale") or 1)
	end
	clearMonsterAccessories(character)
end

_G.MonsterAppearance = MonsterAppearance
