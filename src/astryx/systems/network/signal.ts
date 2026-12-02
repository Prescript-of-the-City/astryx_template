import { Players, RunService } from "@rbxts/services";
import AstryxLogger from "astryx/core/logging";

type T_RemoteCreationRequester = (name: string, folder: Folder) => void;
let remote_creation_requester: T_RemoteCreationRequester | undefined;

function ensure_remote_event(name: string, folder: Folder): RemoteEvent {
	const existing = folder.FindFirstChild(name);
	if (existing !== undefined) {
		return existing as RemoteEvent;
	}

	const remote = new Instance("RemoteEvent");
	remote.Name = name;
	remote.Parent = folder;
	return remote;
}

export function set_signal_remote_creation_requester(requester: T_RemoteCreationRequester): void {
	remote_creation_requester = requester;
}

export class C_Signal<IT_Args extends unknown[]> {
	private remote: RemoteEvent | undefined;
	private readonly name: string;
	private readonly folder: Folder;
	private readonly server_view: T_ServerSignal<IT_Args>;
	private readonly client_view: T_ClientSignal<IT_Args>;

	constructor(name: string, folder: Folder) {
		this.name = name;
		this.folder = folder;
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		const this_ = this;
		this.server_view = {
			connect_server(callback) {
				return this_.connect_server(callback);
			},
			fire_to_client(player, ...args) {
				return this_.fire_to_client(player, ...args);
			},
			fire_to_all_except_client(player, ...args) {
				return this_.fire_to_all_except_client(player, ...args);
			},
			fire_to_all_clients(...args) {
				return this_.fire_to_all_clients(...args);
			},
		};
		this.client_view = {
			connect_client(callback: (...args: IT_Args) => void) {
				return this_.connect_client(callback);
			},
			fire_to_server(...args: IT_Args) {
				return this_.fire_to_server(...args);
			},
		};

		if (RunService.IsServer()) {
			this.remote = ensure_remote_event(name, folder);
		}

		AstryxLogger.log_info(`C_NetworkSignal: initialized remote "${name}"`);
	}

	private get_remote(): RemoteEvent {
		if (this.remote) {
			return this.remote;
		}

		const existing = this.folder.FindFirstChild(this.name);
		if (existing) {
			this.remote = existing as RemoteEvent;
			return this.remote;
		}

		if (RunService.IsClient()) {
			remote_creation_requester?.(this.name, this.folder);
		}

		this.remote = this.folder.WaitForChild(this.name) as RemoteEvent;

		return this.remote;
	}

	as_server(): T_ServerSignal<IT_Args> {
		return this.server_view;
	}

	as_client(): T_ClientSignal<IT_Args> {
		return this.client_view;
	}

	connect_server(callback: (player: Player, ...args: IT_Args) => void): RBXScriptConnection {
		return this.get_remote().OnServerEvent.Connect(callback as (player: Player, ...args: unknown[]) => void);
	}

	connect_client(callback: (...args: IT_Args) => void): RBXScriptConnection {
		return this.get_remote().OnClientEvent.Connect(callback as (...args: unknown[]) => void);
	}

	fire_to_client(player: Player, ...args: IT_Args): void {
		this.get_remote().FireClient(player, ...args);
	}

	fire_to_all_except_client(player: Player, ...args: IT_Args): void {
		Players.GetPlayers()
			.filter((p) => p !== player)
			.forEach((p) => this.get_remote().FireClient(p, ...args));
	}

	fire_to_all_clients(...args: IT_Args): void {
		this.get_remote().FireAllClients(...args);
	}

	fire_to_server(...args: IT_Args): void {
		this.get_remote().FireServer(...args);
	}
}
