import { ReplicatedStorage, RunService } from "@rbxts/services";
import { t } from "@rbxts/t";
import AstryxLogger from "../../core/logging";
import { C_Signal, set_signal_remote_creation_requester } from "./signal";
import { C_Function } from "./function";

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

function should_ignore_proxy_key(key: unknown): boolean {
	if (!t.string(key)) {
		return true;
	}

	if (key === "constructor" || key === "__index" || key === "__newindex") {
		return true;
	}

	const metadata_probe_keys = new Set([
		"__astryx_component_tag",
		"__astryx_component_scope",
		"__astryx_singleton_kind",
		"__astryx_singleton_dependencies",
	]);

	return metadata_probe_keys.has(key);
}

export namespace Network {
	const INTERNAL_ENSURE_SIGNAL_EVENT = "__astryx_ensure_signal";

	export const NETWORK_FOLDER: Folder = (() => {
		let ret: Folder;

		const network_name = "astryx.network";

		if (RunService.IsServer()) {
			const net = ReplicatedStorage.FindFirstChild(network_name);
			if (!net) {
				ret = new Instance("Folder");
				ret.Name = network_name;
				ret.Parent = ReplicatedStorage;
			} else {
				ret = net as Folder;
			}
		} else {
			ret = ReplicatedStorage.WaitForChild(network_name) as Folder;
		}

		return ret;
	})();

	export const INTERNAL_NETWORK_FOLDER: Folder = (() => {
		let ret: Folder;

		const network_name = "astryx.internal.network";

		if (RunService.IsServer()) {
			const net = ReplicatedStorage.FindFirstChild(network_name);
			if (!net) {
				ret = new Instance("Folder");
				ret.Name = network_name;
				ret.Parent = ReplicatedStorage;
			} else {
				ret = net as Folder;
			}
		} else {
			ret = ReplicatedStorage.WaitForChild(network_name) as Folder;
		}

		return ret;
	})();

	if (RunService.IsServer()) {
		const ensure_signal_remote = ensure_remote_event(INTERNAL_ENSURE_SIGNAL_EVENT, INTERNAL_NETWORK_FOLDER);
		ensure_signal_remote.OnServerEvent.Connect((_player: Player, ...args: unknown[]) => {
			const remote_name = args[0];
			const use_internal_folder = args[1];
			if (!t.string(remote_name) || remote_name.size() === 0) {
				return;
			}

			const target_folder =
				t.boolean(use_internal_folder) && use_internal_folder ? INTERNAL_NETWORK_FOLDER : NETWORK_FOLDER;
			ensure_remote_event(remote_name, target_folder);
		});
	}

	set_signal_remote_creation_requester((name, folder) => {
		if (!RunService.IsClient()) {
			return;
		}

		const use_internal_folder = folder === INTERNAL_NETWORK_FOLDER;
		const ensure_signal_remote = INTERNAL_NETWORK_FOLDER.WaitForChild(INTERNAL_ENSURE_SIGNAL_EVENT) as RemoteEvent;
		ensure_signal_remote.FireServer(name, use_internal_folder);
	});

	export function make_signals<S, C>(): T_NetworkSignalBuffer<S, C> {
		AstryxLogger.log_info("make_signals called");

		const cache = new Map<string, C_Signal<unknown[]>>();
		const get_or_create = (key: unknown): C_Signal<unknown[]> => {
			if (!t.string(key)) {
				error(`make_signals expected string key, got ${typeOf(key)}`);
			}

			if (!cache.has(key)) {
				AstryxLogger.log_info(`make_signals: creating signal for "${key}"`);
				cache.set(key, new C_Signal(key, NETWORK_FOLDER));
			} else {
				AstryxLogger.log_info(`make_signals: reusing signal for "${key}"`);
			}
			return cache.get(key)!;
		};

		const make_server_map = (): T_NetworkServerSignalMap<S, C> =>
			setmetatable({} as T_NetworkServerSignalMap<S, C>, {
				__index: (_self: unknown, key: unknown) => {
					if (should_ignore_proxy_key(key)) {
						return undefined;
					}

					return get_or_create(key).as_server();
				},
			}) as T_NetworkServerSignalMap<S, C>;

		const make_client_map = (): T_NetworkClientSignalMap<S, C> =>
			setmetatable({} as T_NetworkClientSignalMap<S, C>, {
				__index: (_self: unknown, key: unknown) => {
					if (should_ignore_proxy_key(key)) {
						return undefined;
					}

					return get_or_create(key).as_client();
				},
			}) as T_NetworkClientSignalMap<S, C>;

		return {
			MakeServer() {
				return make_server_map();
			},
			MakeClient() {
				return make_client_map();
			},
		};
	}

	export function make_internal_signals<S, C>(): T_NetworkSignalBuffer<S, C> {
		AstryxLogger.log_info("make_signals called");

		const cache = new Map<string, C_Signal<unknown[]>>();
		const get_or_create = (key: unknown): C_Signal<unknown[]> => {
			if (!t.string(key)) {
				error(`make_signals expected string key, got ${typeOf(key)}`);
			}

			if (!cache.has(key)) {
				AstryxLogger.log_info(`make_signals: creating signal for "${key}"`);
				cache.set(key, new C_Signal(key, INTERNAL_NETWORK_FOLDER));
			} else {
				AstryxLogger.log_info(`make_signals: reusing signal for "${key}"`);
			}
			return cache.get(key)!;
		};

		const make_server_map = (): T_NetworkServerSignalMap<S, C> =>
			setmetatable({} as T_NetworkServerSignalMap<S, C>, {
				__index: (_self: unknown, key: unknown) => {
					if (should_ignore_proxy_key(key)) {
						return undefined;
					}

					return get_or_create(key).as_server();
				},
			}) as T_NetworkServerSignalMap<S, C>;

		const make_client_map = (): T_NetworkClientSignalMap<S, C> =>
			setmetatable({} as T_NetworkClientSignalMap<S, C>, {
				__index: (_self: unknown, key: unknown) => {
					if (should_ignore_proxy_key(key)) {
						return undefined;
					}

					return get_or_create(key).as_client();
				},
			}) as T_NetworkClientSignalMap<S, C>;

		return {
			MakeServer() {
				return make_server_map();
			},
			MakeClient() {
				return make_client_map();
			},
		};
	}

	export function make_remote_functions<S, C>(): T_NetworkFunctionMap<S, C> {
		AstryxLogger.log_info("make_remote_functions called");

		const cache = new Map<string, C_Function<unknown[]>>();
		const get_or_create = (key: string): C_Function<unknown[]> => {
			if (!cache.has(key)) {
				AstryxLogger.log_info(`make_remote_functions: creating function for "${key}"`);
				cache.set(key, new C_Function(key, NETWORK_FOLDER));
			} else {
				AstryxLogger.log_info(`make_remote_functions: reusing function for "${key}"`);
			}
			return cache.get(key) as C_Function<unknown[]>;
		};

		return setmetatable({} as T_NetworkFunctionMap<S, C>, {
			__index: (_self: unknown, key: unknown) => {
				if (should_ignore_proxy_key(key)) {
					return undefined;
				}

				return get_or_create(key as string);
			},
		}) as T_NetworkFunctionMap<S, C>;
	}
}
