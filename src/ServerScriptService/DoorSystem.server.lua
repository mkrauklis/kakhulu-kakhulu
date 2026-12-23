--[[
	DoorSystem -- generic, tag-based "ClosableDoor" behavior. FacilityBuilder
	places doors and tags them; this script is the only thing that knows
	how they actually behave, so it works no matter which script (or
	Studio hand-edit) adds a new one later via CollectionService.

	A door is a single Part placed in its OPEN position (tucked up out of
	the doorway, non-collidable). Triggering its ProximityPrompt slides it
	down to seal the doorway:
	  - stays CLOSED for 5 seconds (blocks the monster/survivors)
	  - slides back open automatically
	  - then a 10 second cooldown before it can be closed again

	`SlideDistance` (an attribute FacilityBuilder sets per-door, matching
	that door's own height) controls how far it slides down to exactly
	cover the doorway gap.
]]

local CollectionService = game:GetService("CollectionService")
local TweenService = game:GetService("TweenService")

local CLOSED_DURATION = 5
local COOLDOWN_DURATION = 10
local SLIDE_TIME = 0.35

local function setupDoor(door)
	if door:GetAttribute("DoorSetup") then return end
	door:SetAttribute("DoorSetup", true)

	local openCFrame = door.CFrame
	local slideDistance = door:GetAttribute("SlideDistance") or door.Size.Y
	local closedCFrame = openCFrame * CFrame.new(0, -slideDistance, 0)

	door.Anchored = true
	door.CanCollide = false

	local prompt = door:FindFirstChildOfClass("ProximityPrompt")
	if not prompt then
		prompt = Instance.new("ProximityPrompt")
		prompt.Parent = door
	end
	prompt.ActionText = "Close Door"
	prompt.ObjectText = "Door"
	prompt.HoldDuration = 0
	prompt.MaxActivationDistance = 10

	local state = "open" -- open | closed | cooldown

	local function closeDoor()
		if state ~= "open" then return end
		state = "closed"
		prompt.Enabled = false
		door.CanCollide = true
		TweenService:Create(door, TweenInfo.new(SLIDE_TIME), { CFrame = closedCFrame }):Play()

		task.delay(CLOSED_DURATION, function()
			state = "cooldown"
			door.CanCollide = false
			TweenService:Create(door, TweenInfo.new(SLIDE_TIME), { CFrame = openCFrame }):Play()

			task.delay(COOLDOWN_DURATION, function()
				state = "open"
				prompt.Enabled = true
			end)
		end)
	end

	prompt.Triggered:Connect(function()
		closeDoor()
	end)
end

for _, door in ipairs(CollectionService:GetTagged("ClosableDoor")) do
	setupDoor(door)
end
CollectionService:GetInstanceAddedSignal("ClosableDoor"):Connect(setupDoor)
