# Astryx Game Template

A Roblox game project built with **Astryx**, a TypeScript framework for organizing game code into server services, client controllers, tagged components, and typed networking. TypeScript is compiled to Luau with roblox-ts, and Rojo maps the generated scripts into Roblox services.

## Requirements

-   Node.js and Yarn
-   Rojo 7 and the Rojo Studio plugin
-   Roblox Studio

## Getting started

```sh
yarn install
yarn dev
```

`yarn dev` builds the project, watches source files, and starts `rojo serve`. Connect Roblox Studio to the running Rojo server with the Rojo plugin.

## Commands

| Command       | Description                                                      |
| ------------- | ---------------------------------------------------------------- |
| `yarn build`  | Regenerate the Rojo project tree and compile TypeScript to Luau. |
| `yarn dev`    | Build, watch source files, and run `rojo serve`.                 |
| `yarn watch`  | Watch and compile changes without starting Rojo.                 |
| `yarn router` | Regenerate the Rojo project tree from `src`.                     |

## Project layout

```text
src/
  astryx/       Astryx framework
  loader/       Client and server startup scripts
  Client/       Client controllers and client-side code
  Server/       Server services and server-side code
  Shared/       Code shared by both sides
tools/
  feature-router.js
```

The `Client`, `Server`, and `Shared` folder names route scripts to `StarterPlayerScripts`, `ServerScriptService`, and `ReplicatedStorage`. The router also recognizes service names such as `ReplicatedFirst`, `ServerStorage`, and `StarterGui`. Alternatively, add a service affix to a filename, for example `Inventory.server.ts` or `HUD.client.ts`. Routing is case-insensitive; recognized affixes are removed from the Roblox instance name by default.

The router writes `default.project.json` and maps compiled files from `out`. Customize its Rojo tree in `tools/feature-router.js`; running the router regenerates the project file.

## Astryx

Astryx is initialized separately on the server and client. The included loaders call `Astryx.Engine.Dawn` with a base folder; Astryx scans its descendant ModuleScripts, discovers decorated services/controllers and components, and initializes those applicable to the current side. Modules under that base folder are required during discovery on both sides, so avoid putting side-exclusive imports in modules scanned by both.

### Services and controllers

Mark singleton classes with `@Service()` or `@Controller()`. Services are initialized on the server and controllers on the client. `OnInit` runs during initialization; `OnStart` is scheduled afterward. `OnTick(dt)` is connected to `RunService.Heartbeat`, and client-side `OnRender(dt)` is connected to `RenderStepped`.

```ts
import { C_Service } from "astryx/systems/singleton/service";
import { I_Lifecycle } from "astryx/core/types";
import { Service } from "astryx/systems/singleton/decorator";

@Service()
export class ExampleService extends C_Service implements I_Lifecycle {
	OnInit(): void {
		print("ExampleService initialized");
	}

	OnStart(): void {
		print("ExampleService started");
	}
}
```

Services and controllers may declare constructor dependencies with `@Service({ dependencies: [OtherService] })` or `@Controller({ dependencies: [OtherController] })`. Astryx resolves those dependencies before constructing the class; constructors receive the Astryx instance first, followed by the declared dependencies.

### Components

Components extend `C_Component` and bind to Roblox instances tagged with `CollectionService`. The `scope` defaults to `"local"`; `"shared"` places the component in Astryx's separate shared-component registry.

```ts
import { C_Component } from "astryx/systems/component";
import { Component } from "astryx/systems/singleton/decorator";
import { I_Lifecycle } from "astryx/core/types";

@Component({ tag: "Interactable" })
export class InteractableComponent extends C_Component<BasePart> implements I_Lifecycle {
	OnStart(): void {
		print(`Bound to ${this.instance.Name}`);
	}
}
```

### Networking

`Network.make_signals` creates lazily accessed, named RemoteEvent signals. Define the payloads as function signatures to get typed server and client views:

```ts
import { Network } from "astryx/systems/network";

interface ServerToClient {
	Announcement: (message: string) => void;
}

interface ClientToServer {
	RequestAnnouncement: () => void;
}

const signals = Network.make_signals<ServerToClient, ClientToServer>();

const serverSignals = signals.MakeServer();
const clientSignals = signals.MakeClient();

serverSignals.Announcement.fire_to_all_clients("Welcome!");
clientSignals.Announcement.connect_client((message) => print(message));
clientSignals.RequestAnnouncement.fire_to_server();
serverSignals.RequestAnnouncement.connect_server((player) => {
	print(`${player.Name} requested an announcement`);
});
```

Use the server view to listen for client messages and send to clients; use the client view to listen for server messages and send to the server. `Network.make_remote_functions` provides a corresponding API for RemoteFunctions.
