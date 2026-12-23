--[[
	FacilityBuilder -- builds the match arena: a randomized maze of
	corridors (recursive-backtracker algorithm, so it's always fully
	connected/solvable), with a fraction of the openings between cells
	replaced by closable doors (tagged "ClosableDoor" -- DoorSystem.server.lua
	owns their actual behavior) instead of a plain gap, scattering doors
	around the map as the spec asks for.

	Builds into workspace.Facility, destroying and rebuilding on every
	server start (also means the maze layout is different every restart).
	Exposes two marker-part folders, workspace.Facility.SurvivorSpawns and
	.MonsterSpawns, that GameManager reads CFrames from when starting a
	round.
]]

local CollectionService = game:GetService("CollectionService")

local GRID = 5
local CELL_SIZE = 16
local WALL_HEIGHT = 9
local WALL_THICKNESS = 0.6
local DOOR_CHANCE = 0.35

local BASE_X = -CELL_SIZE * GRID / 2
local BASE_Z = -CELL_SIZE * GRID / 2

local old = workspace:FindFirstChild("Facility")
if old then old:Destroy() end

local facility = Instance.new("Folder")
facility.Name = "Facility"
facility.Parent = workspace

local function cellCenter(x, y)
	return BASE_X + (x - 1) * CELL_SIZE + CELL_SIZE / 2, BASE_Z + (y - 1) * CELL_SIZE + CELL_SIZE / 2
end

-- Floor
local floor = Instance.new("Part")
floor.Size = Vector3.new(CELL_SIZE * GRID + 4, 1, CELL_SIZE * GRID + 4)
floor.CFrame = CFrame.new(BASE_X + CELL_SIZE * GRID / 2, -0.5, BASE_Z + CELL_SIZE * GRID / 2)
floor.Anchored = true
floor.Color = Color3.fromRGB(70, 70, 72)
floor.Material = Enum.Material.Concrete
floor.Parent = facility

-- Void kill-plane, well below the floor
local voidKill = Instance.new("Part")
voidKill.Size = Vector3.new(CELL_SIZE * GRID + 200, 1, CELL_SIZE * GRID + 200)
voidKill.CFrame = CFrame.new(BASE_X + CELL_SIZE * GRID / 2, -40, BASE_Z + CELL_SIZE * GRID / 2)
voidKill.Anchored = true
voidKill.CanCollide = false
voidKill.Transparency = 1
voidKill.Parent = facility
voidKill.Touched:Connect(function(hit)
	local character = hit.Parent
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if humanoid then
		humanoid.Health = 0
	end
end)

local function buildWallSegment(centerX, centerZ, orientation)
	local size
	if orientation == "vertical" then
		size = Vector3.new(WALL_THICKNESS, WALL_HEIGHT, CELL_SIZE)
	else
		size = Vector3.new(CELL_SIZE, WALL_HEIGHT, WALL_THICKNESS)
	end
	local wall = Instance.new("Part")
	wall.Size = size
	wall.CFrame = CFrame.new(centerX, WALL_HEIGHT / 2, centerZ)
	wall.Anchored = true
	wall.Color = Color3.fromRGB(95, 92, 88)
	wall.Material = Enum.Material.Concrete
	wall.Parent = facility
end

local function buildDoorSegment(centerX, centerZ, orientation)
	local size
	if orientation == "vertical" then
		size = Vector3.new(WALL_THICKNESS, WALL_HEIGHT, CELL_SIZE - 0.4)
	else
		size = Vector3.new(CELL_SIZE - 0.4, WALL_HEIGHT, WALL_THICKNESS)
	end
	local door = Instance.new("Part")
	door.Size = size
	door.Color = Color3.fromRGB(200, 160, 30)
	door.Material = Enum.Material.Metal
	-- Starts OPEN: tucked directly above the doorway, out of the way.
	door.CFrame = CFrame.new(centerX, WALL_HEIGHT + WALL_HEIGHT / 2, centerZ)
	door.Anchored = true
	door.CanCollide = false
	door:SetAttribute("SlideDistance", WALL_HEIGHT)
	door.Parent = facility
	CollectionService:AddTag(door, "ClosableDoor")
end

local function buildOpening(centerX, centerZ, orientation)
	if math.random() < DOOR_CHANCE then
		buildDoorSegment(centerX, centerZ, orientation)
	end
	-- else: leave it as a plain gap, no geometry needed
end

-- Recursive-backtracker maze generation.
local visited = {}
local open = {} -- open[x][y] = { N=bool, S=bool, E=bool, W=bool }
for x = 1, GRID do
	visited[x] = {}
	open[x] = {}
	for y = 1, GRID do
		visited[x][y] = false
		open[x][y] = {}
	end
end

local function shuffledNeighbors(x, y)
	local list = {}
	if y > 1 then table.insert(list, { x, y - 1, "N", "S" }) end
	if y < GRID then table.insert(list, { x, y + 1, "S", "N" }) end
	if x > 1 then table.insert(list, { x - 1, y, "W", "E" }) end
	if x < GRID then table.insert(list, { x + 1, y, "E", "W" }) end
	for i = #list, 2, -1 do
		local j = math.random(i)
		list[i], list[j] = list[j], list[i]
	end
	return list
end

local function carve(x, y)
	visited[x][y] = true
	for _, n in ipairs(shuffledNeighbors(x, y)) do
		local nx, ny, dir, oppDir = n[1], n[2], n[3], n[4]
		if not visited[nx][ny] then
			open[x][y][dir] = true
			open[nx][ny][oppDir] = true
			carve(nx, ny)
		end
	end
end

carve(math.random(GRID), math.random(GRID))

-- Render walls/doors. Each cell "owns" its West and North edges (shared
-- with the cell of smaller X / smaller Y respectively); the two outer
-- boundary edges not otherwise covered (east of the last column, south of
-- the last row) are built separately below.
for x = 1, GRID do
	for y = 1, GRID do
		local cx, cz = cellCenter(x, y)

		local hasOpeningW = (x > 1) and open[x][y].W
		if not hasOpeningW then
			buildWallSegment(cx - CELL_SIZE / 2, cz, "vertical")
		else
			buildOpening(cx - CELL_SIZE / 2, cz, "vertical")
		end

		local hasOpeningN = (y > 1) and open[x][y].N
		if not hasOpeningN then
			buildWallSegment(cx, cz - CELL_SIZE / 2, "horizontal")
		else
			buildOpening(cx, cz - CELL_SIZE / 2, "horizontal")
		end
	end
end
for y = 1, GRID do
	local _, cz = cellCenter(GRID, y)
	buildWallSegment(BASE_X + CELL_SIZE * GRID, cz, "vertical")
end
for x = 1, GRID do
	local cx, _ = cellCenter(x, GRID)
	buildWallSegment(cx, BASE_Z + CELL_SIZE * GRID, "horizontal")
end

-- Flickering corridor lights, in most but not all cells (some dark
-- patches reads better for a horror-survival map than full even lighting).
for x = 1, GRID do
	for y = 1, GRID do
		if math.random() < 0.6 then
			local cx, cz = cellCenter(x, y)
			local fixture = Instance.new("Part")
			fixture.Size = Vector3.new(2, 0.3, 2)
			fixture.CFrame = CFrame.new(cx, WALL_HEIGHT - 0.3, cz)
			fixture.Anchored = true
			fixture.CanCollide = false
			fixture.Color = Color3.fromRGB(255, 245, 210)
			fixture.Material = Enum.Material.Neon
			fixture.Parent = facility

			local light = Instance.new("PointLight")
			light.Color = Color3.fromRGB(255, 238, 200)
			light.Range = 18
			light.Brightness = 2
			light.Parent = fixture

			task.spawn(function()
				while fixture.Parent do
					task.wait(math.random(2, 6))
					light.Brightness = math.random(0, 1) == 1 and 0.4 or 2
				end
			end)
		end
	end
end

-- Scattered debris for atmosphere and minor cover.
for x = 1, GRID do
	for y = 1, GRID do
		if math.random() < 0.3 then
			local cx, cz = cellCenter(x, y)
			local ox = cx + math.random(-CELL_SIZE / 2 + 3, CELL_SIZE / 2 - 3)
			local oz = cz + math.random(-CELL_SIZE / 2 + 3, CELL_SIZE / 2 - 3)
			local crate = Instance.new("Part")
			crate.Size = Vector3.new(math.random(2, 4), math.random(2, 4), math.random(2, 4))
			crate.CFrame = CFrame.new(ox, crate.Size.Y / 2, oz) * CFrame.Angles(0, math.random() * math.pi * 2, 0)
			crate.Anchored = true
			crate.Color = Color3.fromRGB(90, 70, 50)
			crate.Material = Enum.Material.WoodPlanks
			crate.Parent = facility
		end
	end
end

-- Spawn markers, clustered in opposite corners of the maze.
local survivorSpawns = Instance.new("Folder")
survivorSpawns.Name = "SurvivorSpawns"
survivorSpawns.Parent = facility
local monsterSpawns = Instance.new("Folder")
monsterSpawns.Name = "MonsterSpawns"
monsterSpawns.Parent = facility

local function addSpawnMarkers(parentFolder, gridX, gridY, count)
	local cx, cz = cellCenter(gridX, gridY)
	for i = 1, count do
		local angle = (i / count) * math.pi * 2
		local marker = Instance.new("Part")
		marker.Size = Vector3.new(2, 1, 2)
		marker.CFrame = CFrame.new(cx + math.cos(angle) * 3, 1.5, cz + math.sin(angle) * 3)
		marker.Anchored = true
		marker.CanCollide = false
		marker.Transparency = 1
		marker.Parent = parentFolder
	end
end

addSpawnMarkers(survivorSpawns, 1, 1, 8)
addSpawnMarkers(monsterSpawns, GRID, GRID, 2)
