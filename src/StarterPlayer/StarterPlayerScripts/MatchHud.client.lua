--[[
	MatchHud -- the timer / "MATCH IN PROGRESS" / "N Survivors Left"
	banner, built entirely at runtime (no pre-made GUI objects needed).
	Driven purely by Remotes.RoundStateChanged events from GameManager.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local player = Players.LocalPlayer
local playerGui = player:WaitForChild("PlayerGui")

local remotes = ReplicatedStorage:WaitForChild("Remotes")
local roundStateChanged = remotes:WaitForChild("RoundStateChanged")

local screenGui = Instance.new("ScreenGui")
screenGui.Name = "MatchHud"
screenGui.ResetOnSpawn = false
screenGui.IgnoreGuiInset = true
screenGui.Parent = playerGui

local timerLabel = Instance.new("TextLabel")
timerLabel.Size = UDim2.new(0, 220, 0, 50)
timerLabel.Position = UDim2.new(0.5, -110, 0, 16)
timerLabel.BackgroundTransparency = 1
timerLabel.Font = Enum.Font.Code
timerLabel.TextSize = 36
timerLabel.TextColor3 = Color3.new(1, 1, 1)
timerLabel.TextStrokeTransparency = 0.4
timerLabel.Text = ""
timerLabel.Parent = screenGui

local statusLabel = Instance.new("TextLabel")
statusLabel.Size = UDim2.new(0, 500, 0, 30)
statusLabel.Position = UDim2.new(0.5, -250, 0, 64)
statusLabel.BackgroundTransparency = 1
statusLabel.Font = Enum.Font.GothamBold
statusLabel.TextSize = 20
statusLabel.TextColor3 = Color3.new(1, 1, 1)
statusLabel.TextStrokeTransparency = 0.5
statusLabel.Text = ""
statusLabel.Parent = screenGui

local survivorsLabel = Instance.new("TextLabel")
survivorsLabel.Size = UDim2.new(0, 500, 0, 24)
survivorsLabel.Position = UDim2.new(0.5, -250, 0, 92)
survivorsLabel.BackgroundTransparency = 1
survivorsLabel.Font = Enum.Font.GothamBold
survivorsLabel.TextSize = 18
survivorsLabel.TextColor3 = Color3.fromRGB(235, 70, 70)
survivorsLabel.TextStrokeTransparency = 0.5
survivorsLabel.Text = ""
survivorsLabel.Parent = screenGui

local function formatTime(totalSeconds)
	local m = math.floor(totalSeconds / 60)
	local s = totalSeconds % 60
	return string.format("%d:%02d", m, s)
end

roundStateChanged.OnClientEvent:Connect(function(kind, data)
	if kind == "RoundStarted" then
		statusLabel.Text = "MATCH IN PROGRESS"
		survivorsLabel.Text = data.survivorsLeft .. " Survivors Left"
		timerLabel.Text = formatTime(data.duration)
	elseif kind == "Tick" then
		timerLabel.Text = formatTime(data.timeLeft)
		survivorsLabel.Text = data.survivorsLeft .. " Survivors Left"
	elseif kind == "RoundEnded" then
		statusLabel.Text = data.monsterWon and "THE MONSTER WINS" or "SURVIVORS WIN"
		timerLabel.Text = ""
		survivorsLabel.Text = ""
	elseif kind == "Intermission" then
		statusLabel.Text = "Next round in " .. data.secondsLeft .. "s"
	end
end)
