--[[
	GameManager -- the round state machine. Picks a monster (always a real
	connected player) each round, fills remaining survivor slots with bots
	up to TARGET_SURVIVOR_COUNT, teleports everyone from the Lobby into
	the Facility, runs a 5-minute survive timer with distance-based catch
	detection, pays out currency, then teleports everyone back to the
	Lobby for a short intermission before the next round.

	Broadcasts round state over Remotes.RoundStateChanged so
	MatchHud.client.lua can render the timer / survivors-left / match
	banner.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local remotes = ReplicatedStorage:WaitForChild("Remotes")
local roundStateChanged = remotes:WaitForChild("RoundStateChanged")

-- WaitForChild yields (doesn't error) until LobbyBuilder/FacilityBuilder
-- have created these, so it doesn't matter which script runs first.
local facility = workspace:WaitForChild("Facility")
local survivorSpawnsFolder = facility:WaitForChild("SurvivorSpawns")
local monsterSpawnsFolder = facility:WaitForChild("MonsterSpawns")
local lobby = workspace:WaitForChild("Lobby")
local lobbySpawnsFolder = lobby:WaitForChild("LobbySpawns")

local ROUND_DURATION = 300 -- 5 minutes
local INTERMISSION_DURATION = 10
local TARGET_SURVIVOR_COUNT = 4 -- real survivors are topped up to this many with bots
local CATCH_RADIUS = 6
local STEP = 0.3

local BASE_WALKSPEED = 16
local MONSTER_WALKSPEED = 19 -- a modest, "slightly faster" edge over BASE_WALKSPEED

local SURVIVOR_WIN_REWARD = 10
local MONSTER_WIN_REWARD = 20

local function randomCFrame(folder)
	local children = folder:GetChildren()
	if #children == 0 then return CFrame.new() end
	return children[math.random(#children)].CFrame
end

local function teleportCharacter(character, cframe)
	if character and character.Parent then
		character:PivotTo(cframe)
	end
end

local function getHRP(character)
	return character and character:FindFirstChild("HumanoidRootPart")
end

local function setWalkSpeed(character, speed)
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if humanoid then humanoid.WalkSpeed = speed end
end

local function runRound()
	local players = Players:GetPlayers()
	if #players == 0 then
		task.wait(3)
		return
	end

	local monsterPlayer = players[math.random(#players)]
	local survivorPlayers = {}
	for _, p in ipairs(players) do
		if p ~= monsterPlayer then table.insert(survivorPlayers, p) end
	end

	local botsNeeded = math.max(0, TARGET_SURVIVOR_COUNT - #survivorPlayers)
	local botManager = _G.BotManager
	local bots = (botManager and botManager.SpawnBots(botsNeeded, survivorSpawnsFolder:GetChildren())) or {}

	-- A uniform survivor-entity list covering both real players and bots.
	local survivorEntities = {}
	for _, p in ipairs(survivorPlayers) do
		table.insert(survivorEntities, { kind = "player", player = p })
	end
	for _, b in ipairs(bots) do
		table.insert(survivorEntities, { kind = "bot", bot = b })
	end

	local function entityCharacter(e)
		return e.kind == "player" and e.player.Character or e.bot.Character
	end

	-- Give the monster their equipped monster skin; give survivors their
	-- normal hazmat look (it may already be applied, but this keeps a
	-- just-joined player consistent too).
	local currencyService = _G.CurrencyService
	local monsterAppearance = _G.MonsterAppearance
	local hazmatAppearance = _G.HazmatAppearance
	if monsterPlayer.Character and monsterAppearance and currencyService then
		monsterAppearance.Apply(monsterPlayer.Character, currencyService.GetEquippedMonsterSkin(monsterPlayer))
	end

	-- Teleport everyone into the facility.
	if monsterPlayer.Character then
		teleportCharacter(monsterPlayer.Character, randomCFrame(monsterSpawnsFolder))
		setWalkSpeed(monsterPlayer.Character, MONSTER_WALKSPEED)
	end
	local survivorMarkers = survivorSpawnsFolder:GetChildren()
	for i, e in ipairs(survivorEntities) do
		local character = entityCharacter(e)
		if character and #survivorMarkers > 0 then
			local marker = survivorMarkers[((i - 1) % #survivorMarkers) + 1]
			teleportCharacter(character, marker.CFrame)
			setWalkSpeed(character, BASE_WALKSPEED)
		end
	end

	local eliminated = {}
	local function aliveCount()
		local n = 0
		for _, e in ipairs(survivorEntities) do
			if not eliminated[e] then n += 1 end
		end
		return n
	end
	local function eliminate(e)
		if eliminated[e] then return end
		eliminated[e] = true
		local character = entityCharacter(e)
		if e.kind == "bot" then
			if character then character:Destroy() end
		else
			local humanoid = character and character:FindFirstChildOfClass("Humanoid")
			if humanoid then humanoid.Health = 0 end
		end
	end

	roundStateChanged:FireAllClients("RoundStarted", {
		duration = ROUND_DURATION,
		monsterName = monsterPlayer.Name,
		survivorsLeft = aliveCount(),
	})

	local timeLeft = ROUND_DURATION
	local elapsed = 0
	local monsterWon = false

	while timeLeft > 0 do
		task.wait(STEP)
		elapsed += STEP

		local monsterHRP = getHRP(monsterPlayer.Character)
		if botManager then
			botManager.Tick(monsterHRP and monsterHRP.Position)
		end

		if monsterHRP then
			for _, e in ipairs(survivorEntities) do
				if not eliminated[e] then
					local hrp = getHRP(entityCharacter(e))
					if hrp and (hrp.Position - monsterHRP.Position).Magnitude <= CATCH_RADIUS then
						eliminate(e)
					end
				end
			end
		end

		if elapsed >= 1 then
			elapsed -= 1
			timeLeft -= 1
			roundStateChanged:FireAllClients("Tick", { timeLeft = timeLeft, survivorsLeft = aliveCount() })
		end

		if aliveCount() <= 0 then
			monsterWon = true
			break
		end
	end

	-- Payout.
	if currencyService then
		if monsterWon then
			currencyService.AddCurrency(monsterPlayer, MONSTER_WIN_REWARD)
		else
			for _, e in ipairs(survivorEntities) do
				if e.kind == "player" and not eliminated[e] then
					currencyService.AddCurrency(e.player, SURVIVOR_WIN_REWARD)
				end
			end
		end
	end

	roundStateChanged:FireAllClients("RoundEnded", { monsterWon = monsterWon, monsterName = monsterPlayer.Name })

	-- Clean up bots, revert the monster's appearance, bring everyone back.
	if botManager then botManager.DespawnAll() end
	if monsterPlayer.Character and monsterAppearance then
		monsterAppearance.Revert(monsterPlayer.Character)
		if hazmatAppearance and currencyService then
			hazmatAppearance.Apply(monsterPlayer.Character, currencyService.GetEquippedSkinDef(monsterPlayer))
		end
	end
	for _, p in ipairs(Players:GetPlayers()) do
		setWalkSpeed(p.Character, BASE_WALKSPEED)
		if p.Character then
			teleportCharacter(p.Character, randomCFrame(lobbySpawnsFolder))
		end
	end

	for t = INTERMISSION_DURATION, 1, -1 do
		roundStateChanged:FireAllClients("Intermission", { secondsLeft = t })
		task.wait(1)
	end
end

task.spawn(function()
	while true do
		local ok, err = pcall(runRound)
		if not ok then
			warn("[GameManager] round crashed: " .. tostring(err))
			task.wait(3)
		end
	end
end)
