--[[
	LobbyBuilder -- the waiting-room everyone sits in between rounds: one
	big room (roughly courtroom-sized), red rusty barrels scattered around
	for atmosphere, a cluster of SpawnLocations, and a small raised "shop"
	platform the client-side ShopUI sits near.

	Builds into workspace.Lobby, destroying and rebuilding it on every
	server start so re-running this script (e.g. after a Studio edit) is
	always safe.
]]

local ROOM_SIZE = Vector3.new(80, 20, 50) -- roughly courtroom-sized
local ROOM_CENTER = Vector3.new(-300, 10, 0) -- tucked far away from the facility maze

local old = workspace:FindFirstChild("Lobby")
if old then old:Destroy() end

local lobby = Instance.new("Folder")
lobby.Name = "Lobby"
lobby.Parent = workspace

local function part(size, cframe, color, material)
	local p = Instance.new("Part")
	p.Size = size
	p.CFrame = cframe
	p.Anchored = true
	p.Color = color
	p.Material = material or Enum.Material.Concrete
	p.Parent = lobby
	return p
end

-- Floor / ceiling / 4 walls
local floorY = ROOM_CENTER.Y - ROOM_SIZE.Y / 2
part(Vector3.new(ROOM_SIZE.X, 1, ROOM_SIZE.Z), CFrame.new(ROOM_CENTER.X, floorY, ROOM_CENTER.Z), Color3.fromRGB(90, 90, 95))
part(Vector3.new(ROOM_SIZE.X, 1, ROOM_SIZE.Z), CFrame.new(ROOM_CENTER.X, floorY + ROOM_SIZE.Y, ROOM_CENTER.Z), Color3.fromRGB(60, 60, 65))

local wallColor = Color3.fromRGB(120, 115, 110)
part(Vector3.new(ROOM_SIZE.X, ROOM_SIZE.Y, 1), CFrame.new(ROOM_CENTER.X, ROOM_CENTER.Y, ROOM_CENTER.Z - ROOM_SIZE.Z / 2), wallColor)
part(Vector3.new(ROOM_SIZE.X, ROOM_SIZE.Y, 1), CFrame.new(ROOM_CENTER.X, ROOM_CENTER.Y, ROOM_CENTER.Z + ROOM_SIZE.Z / 2), wallColor)
part(Vector3.new(1, ROOM_SIZE.Y, ROOM_SIZE.Z), CFrame.new(ROOM_CENTER.X - ROOM_SIZE.X / 2, ROOM_CENTER.Y, ROOM_CENTER.Z), wallColor)
part(Vector3.new(1, ROOM_SIZE.Y, ROOM_SIZE.Z), CFrame.new(ROOM_CENTER.X + ROOM_SIZE.X / 2, ROOM_CENTER.Y, ROOM_CENTER.Z), wallColor)

-- Overhead lighting strips
for x = -1, 1 do
	local light = part(Vector3.new(14, 0.3, 2), CFrame.new(ROOM_CENTER.X + x * 22, ROOM_CENTER.Y + ROOM_SIZE.Y / 2 - 0.6, ROOM_CENTER.Z), Color3.fromRGB(255, 250, 220), Enum.Material.Neon)
	local pl = Instance.new("PointLight")
	pl.Color = Color3.fromRGB(255, 244, 210)
	pl.Range = 30
	pl.Brightness = 2
	pl.Parent = light
end

-- Red rusty barrels, scattered
local BARREL_COLOR = Color3.fromRGB(120, 40, 25)
local function buildBarrel(cframe)
	local barrel = Instance.new("Part")
	barrel.Shape = Enum.PartType.Cylinder
	barrel.Size = Vector3.new(3.5, 2, 2)
	barrel.CFrame = cframe * CFrame.Angles(0, 0, math.rad(90))
	barrel.Anchored = true
	barrel.Color = BARREL_COLOR
	barrel.Material = Enum.Material.Metal
	barrel.Parent = lobby
end

math.randomseed(1234) -- fixed layout so the lobby doesn't rearrange every server start
for i = 1, 14 do
	local bx = ROOM_CENTER.X + math.random(-ROOM_SIZE.X / 2 + 6, ROOM_SIZE.X / 2 - 6)
	local bz = ROOM_CENTER.Z + math.random(-ROOM_SIZE.Z / 2 + 6, ROOM_SIZE.Z / 2 - 6)
	-- keep the very center clear for spawns
	if Vector3.new(bx - ROOM_CENTER.X, 0, bz - ROOM_CENTER.Z).Magnitude > 10 then
		buildBarrel(CFrame.new(bx, floorY + 2, bz))
	end
end

-- Spawn locations, clustered near the center
local spawns = Instance.new("Folder")
spawns.Name = "LobbySpawns"
spawns.Parent = lobby
for i = 1, 12 do
	local angle = (i / 12) * math.pi * 2
	local radius = 8
	local spawn = Instance.new("SpawnLocation")
	spawn.Size = Vector3.new(4, 1, 4)
	spawn.CFrame = CFrame.new(
		ROOM_CENTER.X + math.cos(angle) * radius,
		floorY + 0.5,
		ROOM_CENTER.Z + math.sin(angle) * radius
	)
	spawn.Anchored = true
	spawn.CanCollide = true
	spawn.Transparency = 0.6
	spawn.Color = Color3.fromRGB(60, 140, 220)
	spawn.Neutral = true
	spawn.Duration = 0
	spawn.Parent = spawns
end

-- Shop kiosk: just a labeled platform the client ShopUI opens near/from a
-- ProximityPrompt -- the actual shop UI itself is a full-screen client GUI,
-- this is just a physical landmark in the room.
local kiosk = part(Vector3.new(6, 4, 6), CFrame.new(ROOM_CENTER.X - ROOM_SIZE.X / 2 + 10, floorY + 2, ROOM_CENTER.Z), Color3.fromRGB(50, 120, 90), Enum.Material.Metal)
kiosk.Name = "ShopKiosk"
local kioskPrompt = Instance.new("ProximityPrompt")
kioskPrompt.ActionText = "Open Shop"
kioskPrompt.ObjectText = "Skin Shop"
kioskPrompt.MaxActivationDistance = 12
kioskPrompt.Name = "ShopPrompt"
kioskPrompt.Parent = kiosk

workspace:SetAttribute("LobbyCenter_X", ROOM_CENTER.X)
workspace:SetAttribute("LobbyCenter_Y", floorY + 3)
workspace:SetAttribute("LobbyCenter_Z", ROOM_CENTER.Z)
