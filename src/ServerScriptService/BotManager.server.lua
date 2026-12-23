--[[
	BotManager -- survivor NPC bots, so a round can be tested without
	needing a full lobby of real players. Each bot is a bare R15 rig built
	from a blank HumanoidDescription (no asset IDs, so no network/catalog
	dependency, builds instantly and offline), wearing the same base
	hazmat look as a real player.

	AI is intentionally simple for v1: flee directly away from the
	monster's current position when within DETECT_RADIUS, else wander to
	a random nearby point every few seconds. It's straight-line
	Humanoid:MoveTo(), not real pathfinding, so a bot can get stuck on a
	wall corner -- a known limitation, see the README.

	Exposes `_G.BotManager.SpawnBots(count, spawnCFrames)`, `.DespawnAll()`,
	and `.Tick(monsterPosition)` for GameManager to drive once per step.
]]

local Players = game:GetService("Players")

local BASE_WALKSPEED = 16
local DETECT_RADIUS = 40
local FLEE_DISTANCE = 20
local WANDER_INTERVAL = 4
local WANDER_RADIUS = 14

local BotManager = {}
local activeBots = {}

local function createBotCharacter(name, spawnCFrame)
	local desc = Instance.new("HumanoidDescription")
	local ok, model = pcall(function()
		return Players:CreateHumanoidModelFromDescription(desc, Enum.HumanoidRigType.R15)
	end)
	if not ok or not model then
		warn("[BotManager] failed to create bot model: " .. tostring(model))
		return nil
	end

	model.Name = name
	model.Parent = workspace

	local humanoid = model:FindFirstChildOfClass("Humanoid")
	humanoid.WalkSpeed = BASE_WALKSPEED
	humanoid.DisplayName = name

	if spawnCFrame then
		model:PivotTo(spawnCFrame)
	end

	local appearance = _G.HazmatAppearance
	if appearance then
		appearance.Apply(model, { color = Color3.fromRGB(235, 200, 40) })
	end

	return { Character = model, Humanoid = humanoid, Name = name, lastWanderTime = 0 }
end

function BotManager.SpawnBots(count, spawnMarkers)
	local bots = {}
	for i = 1, count do
		local marker = spawnMarkers and #spawnMarkers > 0 and spawnMarkers[((i - 1) % #spawnMarkers) + 1]
		local cframe = marker and marker.CFrame
		local bot = createBotCharacter("Bot" .. i, cframe)
		if bot then table.insert(bots, bot) end
	end
	activeBots = bots
	return bots
end

function BotManager.DespawnAll()
	for _, bot in ipairs(activeBots) do
		if bot.Character then bot.Character:Destroy() end
	end
	activeBots = {}
end

function BotManager.Tick(monsterPosition)
	local now = os.clock()
	for _, bot in ipairs(activeBots) do
		local character = bot.Character
		local hrp = character and character:FindFirstChild("HumanoidRootPart")
		if hrp and bot.Humanoid and bot.Humanoid.Health > 0 then
			local toMonster = monsterPosition and (hrp.Position - monsterPosition)
			if toMonster and toMonster.Magnitude < DETECT_RADIUS then
				local fleeDir = Vector3.new(toMonster.X, 0, toMonster.Z)
				fleeDir = fleeDir.Magnitude > 0.1 and fleeDir.Unit or Vector3.new(1, 0, 0)
				bot.Humanoid:MoveTo(hrp.Position + fleeDir * FLEE_DISTANCE)
				bot.lastWanderTime = now
			elseif now - bot.lastWanderTime > WANDER_INTERVAL then
				bot.lastWanderTime = now
				local angle = math.random() * math.pi * 2
				local dist = math.random(4, WANDER_RADIUS)
				bot.Humanoid:MoveTo(hrp.Position + Vector3.new(math.cos(angle) * dist, 0, math.sin(angle) * dist))
			end
		end
	end
end

_G.BotManager = BotManager
