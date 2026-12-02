import { Players, RunService } from "@rbxts/services";
import AstryxLogger from "astryx/core/logging";

export class C_Function<A extends unknown[]> {
	private func: RemoteFunction | undefined;
	private readonly name: string;
	private readonly folder: Folder;

	constructor(name: string, folder: Folder) {
		this.name = name;
		this.folder = folder;

		if (RunService.IsServer()) {
			const existing = folder.FindFirstChild(name);
			if (existing !== undefined) {
				this.func = existing as RemoteFunction;
			} else {
				const func = new Instance("RemoteFunction");
				func.Name = name;
				func.Parent = folder;
				this.func = func;
			}
		}
		AstryxLogger.log_info(`C_NetworkSignal: initialized remote "${name}"`);
	}

	private get_func(): RemoteFunction {
		if (this.func) {
			return this.func;
		}

		const existing = this.folder.FindFirstChild(this.name);
		this.func = existing ? (existing as RemoteFunction) : (this.folder.WaitForChild(this.name) as RemoteFunction);

		return this.func;
	}

	connect_server(callback: (player: Player, ...args: A) => void) {
		this.get_func().OnServerInvoke = callback as (player: Player, ...args: unknown[]) => void;
	}

	connect_client(callback: (...args: A) => void) {
		this.get_func().OnClientInvoke = callback as (...args: unknown[]) => void;
	}

	invoke_client(player: Player, ...args: A): void {
		this.get_func().InvokeClient(player, ...args);
	}

	invoke_all_except_client(player: Player, ...args: A): void {
		Players.GetPlayers()
			.filter((p) => p !== player)
			.forEach((p) => this.get_func().InvokeClient(p, ...args));
	}

	fire_to_server(...args: A): void {
		this.get_func().InvokeServer(...args);
	}
}
