--[[
	HazmatAppearance -- gives every character the same base "hazmat guy"
	look (every player's own avatar clothing is stripped so skins read
	consistently): a tinted suit, a dark full-face respirator visor with
	two filter canisters, and a backpack oxygen tank -- standing in for
	the reference photo's yellow hazmat suit + gas mask + tank, since a
	script can't create a custom mesh/clothing asset. The tint color (and
	an optional seasonal hat) come from whichever skin is equipped.

	Exposes `_G.HazmatAppearance.Apply(character, def)` where
	`def = { color = Color3, hat = "santa" | "elf" | nil }`, so
	CurrencyAndShop can re-tint a character immediately after an Equip,
	and so BotManager can give bots the same base look.
]]

local Players = game:GetService("Players")

local BODY_PART_NAMES = {
	-- R15
	"UpperTorso", "LowerTorso",
	"LeftUpperArm", "LeftLowerArm", "LeftHand",
	"RightUpperArm", "RightLowerArm", "RightHand",
	"LeftUpperLeg", "LeftLowerLeg", "LeftFoot",
	"RightUpperLeg", "RightLowerLeg", "RightFoot",
	-- R6
	"Torso", "Left Arm", "Right Arm", "Left Leg", "Right Leg",
}
local BODY_PART_SET = {}
for _, n in ipairs(BODY_PART_NAMES) do
	BODY_PART_SET[n] = true
end

local HazmatAppearance = {}

local function clearHazmatAccessories(character)
	for _, inst in ipairs(character:GetChildren()) do
		if inst.Name == "HazmatAccessory" then
			inst:Destroy()
		end
	end
end

local function weldTo(part, anchorPart, character)
	part.Name = "HazmatAccessory"
	part.CanCollide = false
	part.Massless = true
	part.Parent = character
	local weld = Instance.new("WeldConstraint")
	weld.Part0 = part
	weld.Part1 = anchorPart
	weld.Parent = part
end

-- Dark full-face visor + two filter canisters, reading as the reference
-- photo's respirator mask.
local function addRespirator(head, character)
	local visor = Instance.new("Part")
	visor.Size = Vector3.new(1.6, 0.9, 0.3)
	visor.Color = Color3.fromRGB(20, 20, 25)
	visor.Material = Enum.Material.Glass
	visor.Transparency = 0.2
	visor.CFrame = head.CFrame * CFrame.new(0, -0.05, -0.55)
	weldTo(visor, head, character)

	for _, side in ipairs({ -1, 1 }) do
		local filter = Instance.new("Part")
		filter.Shape = Enum.PartType.Cylinder
		filter.Size = Vector3.new(0.35, 0.3, 0.3)
		filter.Color = Color3.fromRGB(35, 35, 38)
		filter.Material = Enum.Material.Metal
		filter.CFrame = head.CFrame * CFrame.new(side * 0.55, -0.3, -0.35) * CFrame.Angles(0, 0, math.rad(90))
		weldTo(filter, head, character)
	end
end

-- A backpack oxygen tank, welded to the torso.
local function addOxygenTank(character)
	local torso = character:FindFirstChild("UpperTorso") or character:FindFirstChild("Torso")
	if not torso then return end

	local tank = Instance.new("Part")
	tank.Shape = Enum.PartType.Cylinder
	tank.Size = Vector3.new(1.6, 0.55, 0.55)
	tank.Color = Color3.fromRGB(130, 135, 140)
	tank.Material = Enum.Material.Metal
	tank.CFrame = torso.CFrame * CFrame.new(0, 0.1, 0.55) * CFrame.Angles(0, 0, math.rad(90))
	weldTo(tank, torso, character)
end

local function addHat(head, character, kind)
	local bodyColor, brimColor
	if kind == "santa" then
		bodyColor = Color3.fromRGB(180, 20, 25)
		brimColor = Color3.fromRGB(245, 245, 245)
	elseif kind == "elf" then
		bodyColor = Color3.fromRGB(25, 130, 60)
		brimColor = Color3.fromRGB(235, 210, 60)
	else
		return
	end

	local cap = Instance.new("Part")
	cap.Shape = Enum.PartType.Cylinder
	cap.Size = Vector3.new(1.1, 0.9, 0.9)
	cap.Color = bodyColor
	cap.Material = Enum.Material.Fabric
	cap.CFrame = head.CFrame * CFrame.new(0, 0.75, 0) * CFrame.Angles(0, 0, math.rad(90))
	weldTo(cap, head, character)

	local brim = Instance.new("Part")
	brim.Shape = Enum.PartType.Cylinder
	brim.Size = Vector3.new(0.3, 1.05, 1.05)
	brim.Color = brimColor
	brim.Material = Enum.Material.Fabric
	brim.CFrame = head.CFrame * CFrame.new(0, 0.35, 0) * CFrame.Angles(0, 0, math.rad(90))
	weldTo(brim, head, character)

	local tip = Instance.new("Part")
	tip.Shape = Enum.PartType.Ball
	tip.Size = Vector3.new(0.4, 0.4, 0.4)
	tip.Color = brimColor
	tip.Material = Enum.Material.Fabric
	tip.CFrame = head.CFrame * CFrame.new(0, 1.3, 0)
	weldTo(tip, head, character)
end

function HazmatAppearance.Apply(character, def)
	def = def or {}
	local color = def.color or Color3.fromRGB(235, 200, 40)

	-- Strip the player's own clothing so every hazmat suit looks the same
	-- regardless of their actual avatar outfit.
	for _, inst in ipairs(character:GetChildren()) do
		if inst:IsA("Shirt") or inst:IsA("Pants") or inst:IsA("ShirtGraphic") then
			inst:Destroy()
		end
	end

	for _, part in ipairs(character:GetDescendants()) do
		if part:IsA("BasePart") and BODY_PART_SET[part.Name] then
			part.Color = color
			part.Material = Enum.Material.Plastic
		end
	end

	clearHazmatAccessories(character)

	local head = character:FindFirstChild("Head")
	if head then
		addRespirator(head, character)
		if def.hat then
			addHat(head, character, def.hat)
		end
	end
	addOxygenTank(character)
end

Players.PlayerAdded:Connect(function(player)
	player.CharacterAdded:Connect(function(character)
		character:WaitForChild("Humanoid")
		-- The default avatar's own Shirt/Pants can land a moment after
		-- CharacterAdded fires -- wait a beat so there's nothing left to
		-- strip after we've already applied the suit color.
		task.wait(0.3)
		local currencyService = _G.CurrencyService
		local def = currencyService and currencyService.GetEquippedSkinDef(player)
		HazmatAppearance.Apply(character, def)
	end)
end)

_G.HazmatAppearance = HazmatAppearance
