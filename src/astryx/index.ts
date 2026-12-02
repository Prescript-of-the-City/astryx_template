import { CollectionService, RunService } from "@rbxts/services";
import AstryxLogger from "./core/logging";
import Signal from "@rbxts/signal";
import {
	C_Component,
	T_ComponentBoundInstance,
	T_ComponentClass,
	T_AttributeDecoratorOptions,
} from "./systems/component";
import { C_Error, E_ErrorKind } from "./core/result";
import { C_Singleton } from "./systems/singleton";
import { Network } from "./systems/network";
import { I_Lifecycle } from "./core/types";
import { _INTERNAL_AstryxNetwork_Signals_Buffer } from "./systems/network/internal";
import {
	ASTRYX_COMPONENT_TAG_KEY,
	ASTRYX_COMPONENT_SCOPE_KEY,
	ASTRYX_SINGLETON_DEPENDENCIES_KEY,
	ASTRYX_SINGLETON_KIND_KEY,
	T_SingletonKind,
} from "./systems/singleton/decorator";

type T_DawnOptions = {
	base_folder?: Folder;
	components_folder?: Folder;
	shared_components_folder?: Folder;
	services_folder?: Folder;
	controller_folder?: Folder;
};

type T_StaticFieldAccessor<TValue> = {
	get(default_value?: TValue): TValue;
	set(value: TValue): TValue;
	has(): boolean;
	clear(): void;
	update(updater: (current: TValue | undefined) => TValue): TValue;
	wait_for_populate(): Promise<TValue>;
};

type T_StaticFields<TFields extends object> = {
	[K in keyof TFields]: T_StaticFieldAccessor<TFields[K]>;
};

type T_SingletonCtor = new (...args: unknown[]) => C_Singleton;

function has_component_tag_metadata(value: unknown): value is Record<string, unknown> {
	if (value === undefined || !typeIs(value, "table")) {
		return false;
	}

	const component_tag = (value as Record<string, unknown>)[ASTRYX_COMPONENT_TAG_KEY];
	return typeIs(component_tag, "string") && component_tag.size() > 0;
}

function has_singleton_kind_metadata(value: unknown): value is Record<string, unknown> {
	if (value === undefined || !typeIs(value, "table")) {
		return false;
	}

	const singleton_kind = (value as Record<string, unknown>)[ASTRYX_SINGLETON_KIND_KEY];
	return typeIs(singleton_kind, "string") && (singleton_kind === "controller" || singleton_kind === "service");
}

function find_component_exports(value: unknown): Array<Record<string, unknown>> {
	const found: Array<Record<string, unknown>> = [];

	if (has_component_tag_metadata(value)) {
		found.push(value as Record<string, unknown>);
		return found;
	}

	if (!typeIs(value, "table")) {
		return found;
	}

	// eslint-disable-next-line roblox-ts/no-array-pairs
	for (const [_, v] of pairs(value as Record<string, unknown>)) {
		if (has_component_tag_metadata(v)) {
			found.push(v as Record<string, unknown>);
		}
	}

	return found;
}

function should_skip_default_roblox_module(
	module_script: ModuleScript,
	base_folder: Folder,
	is_client: boolean,
): boolean {
	if (!is_client) {
		return false;
	}

	const blocked_top_level = new Set(["PlayerModule", "Chat", "ChatScript"]);
	let current: Instance = module_script;
	let top_level_child: string | undefined;

	while (current.Parent !== undefined) {
		if (current.Parent === base_folder) {
			top_level_child = current.Name;
			break;
		}

		current = current.Parent;
	}

	return top_level_child !== undefined && blocked_top_level.has(top_level_child);
}

/** dying schizophrenic delusions of a C++ dev making a roblox game engine without a TS transformer **/
/** typescript transformer is in the works though 🤫 **/
/** nevermind lmfao never listen to me again **/

class C_AstryxMain {
	static intialized_buffers = {
		components: false,
		client_dawn: false,
		server_dawn: false,
	};

	async fully_intialized() {
		for (const [_, y] of pairs(C_AstryxMain.intialized_buffers)) {
			let isInit = true;

			while (y === false) {
				isInit = false;
			}

			if (isInit) return true;
		}
	}

	constructor() {}

	/** @hidden */
	C_INTERNAL = class {
		conns: Map<string, Signal> = new Map();
		components: Map<Instance, Array<C_Component>> = new Map();
		shared_components: Map<Instance, Array<C_Component>> = new Map();
		singletons: Array<C_Singleton> = [];
		singletons_by_ctor: Map<T_SingletonCtor, C_Singleton> = new Map();
		static_namespaces: Map<string, Map<string, unknown>> = new Map();
		static_waiters: Map<string, Map<string, Array<(value: unknown) => void>>> = new Map();

		component_folders: {
			server: Folder | undefined;
			client: Folder | undefined;
			shared: Folder | undefined;
		} = {} as {
			server: Folder | undefined;
			client: Folder | undefined;
			shared: Folder | undefined;
		};
	};

	/** @hidden */
	C_Statics = class {
		private engine: C_AstryxMain;

		constructor(engine: C_AstryxMain) {
			this.engine = engine;
		}

		private make_field_accessor<TValue>(
			field_store: Map<string, unknown>,
			field_name: string,
			namespace_label: string,
			resolve_waiters: (value: TValue) => void,
			register_waiter: (waiter: (value: TValue) => void) => void,
		): T_StaticFieldAccessor<TValue> {
			return {
				get(default_value?: TValue) {
					if (field_store.has(field_name)) {
						return field_store.get(field_name) as TValue;
					}

					if (default_value !== undefined) {
						field_store.set(field_name, default_value as unknown);
						resolve_waiters(default_value);
						AstryxLogger.log_info(
							`Static[${namespace_label}].${field_name} initialized with default value`,
						);
						return default_value;
					}

					return undefined as unknown as TValue;
				},
				set(value: TValue) {
					field_store.set(field_name, value as unknown);
					resolve_waiters(value);
					AstryxLogger.log_info(`Static[${namespace_label}].${field_name} updated via set()`);
					return value;
				},
				has() {
					return field_store.has(field_name);
				},
				clear() {
					field_store.delete(field_name);
					AstryxLogger.log_info(`Static[${namespace_label}].${field_name} cleared`);
				},
				update(updater) {
					const next_value = updater(field_store.get(field_name) as TValue | undefined);
					field_store.set(field_name, next_value as unknown);
					resolve_waiters(next_value);
					AstryxLogger.log_info(`Static[${namespace_label}].${field_name} updated via update()`);
					return next_value;
				},
				wait_for_populate() {
					if (field_store.has(field_name)) {
						return Promise.resolve(field_store.get(field_name) as TValue);
					}

					AstryxLogger.log_info(`Static[${namespace_label}].${field_name} waiting for populate`);
					return new Promise<TValue>((resolve) => {
						register_waiter((value: TValue) => {
							AstryxLogger.log_info(
								`Static[${namespace_label}].${field_name} wait_for_populate resolved`,
							);
							resolve(value);
						});
					});
				},
			};
		}

		private resolve_store(namespace?: string): Map<string, unknown> {
			if (namespace === undefined || namespace.size() === 0) {
				return new Map();
			}

			const existing = this.engine.INTERNAL.static_namespaces.get(namespace);
			if (existing !== undefined) {
				AstryxLogger.log_info(`Static namespace reused: ${namespace}`);
				return existing;
			}

			const created = new Map<string, unknown>();
			this.engine.INTERNAL.static_namespaces.set(namespace, created);
			AstryxLogger.log_info(`Static namespace created: ${namespace}`);
			return created;
		}

		MakeFields<TFields extends object>(namespace?: string): T_StaticFields<TFields> {
			const namespace_label = namespace !== undefined && namespace.size() > 0 ? namespace : "local";
			AstryxLogger.log_info(`Static.MakeFields() called for namespace: ${namespace_label}`);
			const field_store = this.resolve_store(namespace);
			const accessor_cache = new Map<string, unknown>();
			const waiter_store =
				namespace !== undefined && namespace.size() > 0
					? this.get_or_create_waiter_store(namespace)
					: new Map<string, Array<(value: unknown) => void>>();

			const resolve_waiters = <TValue>(field_name: string, value: TValue) => {
				const pending_waiters = waiter_store.get(field_name);
				if (pending_waiters === undefined || pending_waiters.size() === 0) {
					return;
				}

				waiter_store.delete(field_name);
				pending_waiters.forEach((waiter) => waiter(value as unknown));
			};

			const register_waiter = <TValue>(field_name: string, waiter: (value: TValue) => void) => {
				const pending_waiters = waiter_store.get(field_name);
				if (pending_waiters !== undefined) {
					pending_waiters.push(waiter as unknown as (value: unknown) => void);
					return;
				}

				waiter_store.set(field_name, [waiter as unknown as (value: unknown) => void]);
			};

			const fields = setmetatable(
				{},
				{
					__index: (_, key: unknown) => {
						if (!typeIs(key, "string")) {
							return undefined;
						}

						const cached = accessor_cache.get(key);
						if (cached !== undefined) {
							return cached;
						}

						const accessor_with_waiters = this.make_field_accessor(
							field_store,
							key,
							namespace_label,
							(value) => resolve_waiters(key, value),
							(waiter) => register_waiter(key, waiter),
						);
						accessor_cache.set(key, accessor_with_waiters as unknown);
						AstryxLogger.log_info(`Static accessor created for ${namespace_label}.${key}`);
						return accessor_with_waiters;
					},
				},
			);

			return fields as T_StaticFields<TFields>;
		}

		private get_or_create_waiter_store(namespace: string): Map<string, Array<(value: unknown) => void>> {
			const existing = this.engine.INTERNAL.static_waiters.get(namespace);
			if (existing !== undefined) {
				return existing;
			}

			const created = new Map<string, Array<(value: unknown) => void>>();
			this.engine.INTERNAL.static_waiters.set(namespace, created);
			return created;
		}
	};

	/** @hidden */
	C_Engine = class {
		private engine: C_AstryxMain;

		constructor(engine: C_AstryxMain) {
			this.engine = engine;
		}

		Dawn(dawn_options: T_DawnOptions): Promise<C_Error | C_AstryxMain> {
			const dawn_start = os.clock();
			const is_client = RunService.IsClient();
			const base_folder = dawn_options.base_folder;
			const expected_singleton_kind: T_SingletonKind = is_client ? "controller" : "service";
			const dawn_trace = debug.traceback("", 2).gsub("^%s+", "")[0].split("\n")[0];
			AstryxLogger.log_info(`Dawn() called on ${is_client ? "client" : "server"}: > ${dawn_trace}`);

			if (is_client) {
				const trace = debug.traceback("", 2).gsub("^%s+", "")[0];
				if (C_AstryxMain.intialized_buffers.client_dawn) {
					AstryxLogger.log_error("Dawn() already called on client side, and just got called again");
					return Promise.reject(
						new C_Error("Double-call of Dawn()", E_ErrorKind.AlreadyInitialized),
					) as Promise<C_Error>;
				}

				if (dawn_options.services_folder)
					AstryxLogger.log_warn(`Dawn({}.services_folder) is being used on the client: > ${trace}`);

				if (!base_folder && !dawn_options.controller_folder) {
					AstryxLogger.log_warn("bro where the fuck is your controller folder(client), im leaving.");
				}

				if (!base_folder && !dawn_options.components_folder && !dawn_options.shared_components_folder) {
					AstryxLogger.log_warn("bro where the fuck are your component folders(client), im leaving.");
				}

				_INTERNAL_AstryxNetwork_Signals_Buffer
					.MakeClient()
					.__astryx_component_shared.connect_client((i: Instance, c: C_Component) => {
						const cur_components = this.engine.INTERNAL.shared_components.get(i);
						if (!cur_components) this.engine.INTERNAL.shared_components.set(i, []);

						cur_components?.push(c);
					});
			} else {
				if (C_AstryxMain.intialized_buffers.server_dawn) {
					AstryxLogger.log_error("Dawn() already called on server side, and just got called again");
					return Promise.reject(
						new C_Error("Double-call of Dawn()", E_ErrorKind.AlreadyInitialized),
					) as Promise<C_Error>;
				}
				if (!base_folder && !dawn_options.services_folder) {
					AstryxLogger.log_warn("bro where the fuck is your services folder(server), im leaving.");
					return Promise.reject(
						new C_Error("no services_folder in server's dawn", E_ErrorKind.InvalidArgument),
					) as Promise<C_Error>;
				}
				if (dawn_options.controller_folder) {
					AstryxLogger.log_warn(
						`Dawn({}.controller_folder) is being used on the server: > ${
							debug.traceback("", 2).gsub("^%s+", "")[0]
						}`,
					);
				}
			}

			const base_modules = base_folder
				? base_folder
						.GetDescendants()
						.filter(
							(descendant): descendant is ModuleScript =>
								descendant.IsA("ModuleScript") &&
								!should_skip_default_roblox_module(descendant, base_folder, is_client),
						)
				: undefined;

			if (base_modules) {
				base_modules.forEach((module_script) => {
					const script_export = require(module_script) as unknown;
					if (has_singleton_kind_metadata(script_export)) {
						return;
					}

					const component_exports = find_component_exports(script_export);
					if (component_exports.size() === 0) {
						AstryxLogger.log_info(`skipping ${module_script.Name}, it doesn't export component metadata`);
						return;
					}

					component_exports.forEach((component_export) => {
						const component_tag = component_export[ASTRYX_COMPONENT_TAG_KEY];
						if (!typeIs(component_tag, "string") || component_tag.size() === 0) {
							return;
						}

						const component_scope = component_export[ASTRYX_COMPONENT_SCOPE_KEY];
						const use_shared = typeIs(component_scope, "string") && component_scope === "shared";
						this.engine.Components.intialize_component_class(
							component_export,
							use_shared,
							module_script.Name,
						);
					});
				});

				C_AstryxMain.intialized_buffers.components = true;
			} else {
				if (dawn_options.components_folder) {
					this.engine.INTERNAL.component_folders[is_client ? "client" : "server"] =
						dawn_options.components_folder;
					this.engine.Components.intialize_folder(dawn_options.components_folder, false);
				}

				if (dawn_options.shared_components_folder) {
					this.engine.INTERNAL.component_folders.shared = dawn_options.shared_components_folder;
					this.engine.Components.intialize_folder(dawn_options.shared_components_folder, true);
				}

				if (dawn_options.components_folder || dawn_options.shared_components_folder) {
					C_AstryxMain.intialized_buffers.components = true;
				}
			}

			const script_list = base_modules
				? base_modules
				: is_client
				? dawn_options.controller_folder!.GetDescendants()
				: dawn_options.services_folder!.GetDescendants();
			const timesetupstart = os.clock();
			const singleton_script_names: Map<T_SingletonCtor, string> = new Map();
			const singleton_ctors: Array<T_SingletonCtor> = [];

			script_list.forEach((singleton_script) => {
				if (!singleton_script.IsA("ModuleScript")) {
					AstryxLogger.log_info(
						`non module script found in ${is_client ? "controller" : "service"} folder, ignoring}`,
					);
					return;
				}

				const module_exports = require(singleton_script) as unknown;
				let script_class: T_SingletonCtor;

				if (base_modules) {
					let found: T_SingletonCtor | undefined;
					if (typeIs(module_exports, "table")) {
						// eslint-disable-next-line roblox-ts/no-array-pairs
						for (const [_, v] of pairs(module_exports as Record<string, unknown>)) {
							if (has_singleton_kind_metadata(v)) {
								const kind = (v as Record<string, unknown>)[ASTRYX_SINGLETON_KIND_KEY];
								if (kind === expected_singleton_kind) {
									found = v as unknown as T_SingletonCtor;
									break;
								}
							}
						}
					}
					if (found === undefined) return;
					script_class = found;
				} else {
					script_class = module_exports as T_SingletonCtor;
				}

				singleton_script_names.set(script_class, singleton_script.Name);
				singleton_ctors.push(script_class);
			});

			const currently_resolving = new Map<T_SingletonCtor, boolean>();
			const resolve_singleton = (ctor: T_SingletonCtor): C_Singleton | undefined => {
				const existing_singleton = this.engine.INTERNAL.singletons_by_ctor.get(ctor);
				if (existing_singleton !== undefined) {
					return existing_singleton;
				}

				if (currently_resolving.get(ctor)) {
					AstryxLogger.log_error(
						`cyclic singleton dependencies found while resolving ${
							singleton_script_names.get(ctor) ?? "unknown"
						}`,
					);
					return undefined;
				}

				currently_resolving.set(ctor, true);

				const ctor_record = ctor as unknown as Record<string, unknown>;
				const dependency_metadata = ctor_record[ASTRYX_SINGLETON_DEPENDENCIES_KEY];
				const dependency_ctors = typeIs(dependency_metadata, "table")
					? (dependency_metadata as unknown as Array<T_SingletonCtor>)
					: [];
				const resolved_dependencies: Array<C_Singleton> = [];

				for (const dependency_ctor of dependency_ctors) {
					const resolved_dependency = resolve_singleton(dependency_ctor);
					if (resolved_dependency === undefined) {
						AstryxLogger.log_error(
							`failed to resolve dependency for ${singleton_script_names.get(ctor) ?? "unknown"}`,
						);
						currently_resolving.set(ctor, false);
						return undefined;
					}

					resolved_dependencies.push(resolved_dependency);
				}

				const new_singleton = new ctor(Astryx, ...resolved_dependencies);

				if (!(new_singleton instanceof C_Singleton)) {
					AstryxLogger.log_info(
						`${singleton_script_names.get(ctor) ?? "unknown"} not instance of C_Singleton`,
					);
					currently_resolving.set(ctor, false);
					return undefined;
				}

				this.engine.INTERNAL.singletons_by_ctor.set(ctor, new_singleton);
				this.engine.INTERNAL.singletons.push(new_singleton);

				AstryxLogger.log_info(
					`made ${is_client ? "controller" : "service"} ${singleton_script_names.get(ctor) ?? "unknown"}`,
				);
				const lifecycle = new_singleton as unknown as I_Lifecycle;

				if (lifecycle.OnInit !== undefined) {
					lifecycle.OnInit();
					AstryxLogger.log_info(`called ${singleton_script_names.get(ctor) ?? "unknown"}.OnInit`);
				}

				task.spawn(() => {
					if (lifecycle.OnStart !== undefined) {
						lifecycle.OnStart();
						AstryxLogger.log_info(`Called ${singleton_script_names.get(ctor) ?? "unknown"}.OnStart`);
					}

					if (lifecycle.OnRender !== undefined) {
						if (is_client) {
							RunService.RenderStepped.Connect((dt) => lifecycle.OnRender?.(dt));
							AstryxLogger.log_info(
								`Hooked ${singleton_script_names.get(ctor) ?? "unknown"}.OnRender into RenderStepped`,
							);
						} else {
							AstryxLogger.log_error(
								`are you fucking stupid, ${
									singleton_script_names.get(ctor) ?? "unknown"
								} just called OnRender(client call on server). go fuck yourself.`,
							);
						}
					}

					if (lifecycle.OnTick !== undefined) {
						RunService.Heartbeat.Connect((dt) => lifecycle.OnTick?.(dt));
						AstryxLogger.log_info(
							`Hooked ${singleton_script_names.get(ctor) ?? "unknown"}.OnTick into Heartbeat`,
						);
					}
				});

				currently_resolving.set(ctor, false);
				return new_singleton;
			};

			singleton_ctors.forEach((ctor) => {
				resolve_singleton(ctor);
			});

			const timesetupend = os.clock();
			AstryxLogger.log_bypass_info(
				`intializing ${is_client ? "controllers" : "services"} took ${math.floor(
					(timesetupend - timesetupstart) * 1000,
				)}ms`,
			);

			C_AstryxMain.intialized_buffers.client_dawn = is_client
				? true
				: C_AstryxMain.intialized_buffers.client_dawn;
			C_AstryxMain.intialized_buffers.server_dawn = !is_client
				? true
				: C_AstryxMain.intialized_buffers.server_dawn;

			const dawn_end = os.clock();
			AstryxLogger.log_bypass_info(
				`dawn (${is_client ? "client" : "server"}) took ${math.floor((dawn_end - dawn_start) * 1000)}ms`,
			);

			return Promise.resolve(this.engine);
		}
	};

	/** @hidden */
	C_Components = class {
		private engine: C_AstryxMain;

		constructor(engine: C_AstryxMain) {
			this.engine = engine;

			if (RunService.IsServer()) {
				_INTERNAL_AstryxNetwork_Signals_Buffer
					.MakeServer()
					.__astryx_component_shared_remove.connect_server((_, inst: Instance, ctor: C_Component) => {
						this.remove_component(inst, ctor as unknown as T_ComponentClass);
					});
			}
		}

		private get_component_map(use_shared: boolean): Map<Instance, Array<C_Component>> {
			return use_shared ? this.engine.INTERNAL.shared_components : this.engine.INTERNAL.components;
		}

		private has_component_instance<T extends C_Component>(
			components: Array<C_Component> | undefined,
			ctor: T_ComponentClass<T>,
		): boolean {
			let found = false;
			components?.forEach((component) => {
				if (component instanceof ctor) {
					found = true;
				}
			});

			return found;
		}

		private resolve_component_tag_object<T extends C_Component>(
			ctor: unknown,
		): T_AttributeDecoratorOptions | undefined {
			if (ctor === undefined || !typeIs(ctor, "table")) {
				return undefined;
			}

			const ctor_record = ctor as unknown as Record<string, unknown>;
			const static_tag_object = ctor_record.tag_object;
			const static_tag = typeIs(static_tag_object, "table")
				? (static_tag_object as unknown as Record<string, unknown>).tag
				: undefined;
			const static_scope = typeIs(static_tag_object, "table")
				? (static_tag_object as unknown as Record<string, unknown>).scope
				: undefined;
			if (typeIs(static_tag, "string") && static_tag.size() > 0) {
				return {
					tag: static_tag,
					scope: typeIs(static_scope, "string") && static_scope === "shared" ? "shared" : "local",
				};
			}

			const tagged = ctor_record[ASTRYX_COMPONENT_TAG_KEY];
			const scoped = ctor_record[ASTRYX_COMPONENT_SCOPE_KEY];
			if (typeIs(tagged, "string") && tagged.size() > 0) {
				const resolved_scope = typeIs(scoped, "string") && scoped === "shared" ? "shared" : "local";
				return {
					tag: tagged,
					scope: resolved_scope,
				};
			}

			return undefined;
		}

		private bind_component_to_tag<T extends C_Component>(
			ctor: T_ComponentClass<T>,
			tag_object: T_AttributeDecoratorOptions,
			use_shared: boolean,
		): void {
			const tag_name = tag_object.tag;

			if (tag_name === undefined || tag_name.size() === 0) {
				AstryxLogger.log_info("component doesn't have a tag, skipping tag binding");
				return;
			}

			CollectionService.GetTagged(tag_name).forEach((instance) => {
				this.add_component(instance, ctor, use_shared);
			});

			CollectionService.GetInstanceAddedSignal(tag_name).Connect((instance) => {
				this.add_component(instance, ctor, use_shared);
			});

			CollectionService.GetInstanceRemovedSignal(tag_name).Connect((instance) => {
				const component_map = this.get_component_map(use_shared);
				component_map.delete(instance);
			});

			AstryxLogger.log_info(`bound component script to tag ${tag_name}`);
		}

		private intialize_script(component_script: ModuleScript, use_shared: boolean): void {
			this.intialize_component_class(require(component_script) as unknown, use_shared, component_script.Name);
		}

		intialize_component_class(component_class: unknown, use_shared: boolean, source_name = "component"): void {
			const tag_object = this.resolve_component_tag_object(component_class);

			if (tag_object === undefined || tag_object.tag === undefined || tag_object.tag.size() === 0) {
				AstryxLogger.log_info(`${source_name} doesn't have a tag, ignoring some shite`);
				return;
			}

			this.bind_component_to_tag(component_class as T_ComponentClass, tag_object, use_shared);
		}

		intialize_folder(folder: Folder, use_shared: boolean): void {
			folder.GetDescendants().forEach((component_script) => {
				if (!component_script.IsA("ModuleScript")) {
					return;
				}

				this.intialize_script(component_script, use_shared);
			});
		}

		get_component<T extends C_Component>(instance: Instance, ctor: T_ComponentClass<T>): Promise<T | undefined> {
			if (!this.engine.fully_intialized()) {
				AstryxLogger.log_warn("get_component() called before dawn! yielding execution until dawn is called!");
				while (!this.engine.fully_intialized()) {
					wait(0.05);
				}
			}

			const components = this.engine.INTERNAL.components.get(instance);
			const shared_components = this.engine.INTERNAL.shared_components.get(instance);
			let found_component: T | undefined;

			components?.forEach((c) => {
				if (c instanceof ctor) {
					found_component = c as T;
				}
			});

			shared_components?.forEach((c) => {
				if (c instanceof ctor) {
					found_component = c as T;
				}
			});

			return Promise.resolve(found_component);
		}

		add_component<T extends C_Component>(
			instance: Instance,
			ctor: T_ComponentClass<T>,
			use_shared = false,
		): Promise<T | undefined> {
			const component_map = this.get_component_map(use_shared);
			const current_components = component_map.get(instance);

			if (this.has_component_instance(current_components, ctor)) {
				let found_component: T | undefined;
				current_components?.forEach((component) => {
					if (component instanceof ctor) {
						found_component = component as T;
					}
				});

				return Promise.resolve(found_component);
			}

			const tag_object = this.resolve_component_tag_object(ctor);
			const component = new ctor(instance as T_ComponentBoundInstance<T>, tag_object);
			const lifecycle = component as unknown as I_Lifecycle;

			if (current_components) {
				current_components.push(component);
			} else {
				component_map.set(instance, [component]);
			}

			if (lifecycle.OnInit !== undefined) {
				lifecycle.OnInit();
			}

			if (lifecycle.OnStart !== undefined) {
				task.spawn(() => lifecycle.OnStart?.());
			}

			return Promise.resolve(component);
		}

		remove_component<T extends C_Component>(instance: Instance, ctor: T_ComponentClass<T>) {
			this.engine.INTERNAL.components.forEach((compList, boundInst) => {
				if (boundInst === instance) {
					compList.forEach((comp, index) => {
						if ((ctor as unknown as C_Component) === comp) {
							compList.remove(index);
						}
					});
				}
			});

			if (RunService.IsServer()) {
				this.engine.INTERNAL.shared_components.forEach((compList, boundInst) => {
					if (boundInst === instance) {
						compList.forEach((comp, index) => {
							if ((ctor as unknown as C_Component) === comp) {
								compList.remove(index);
							}
						});
					}
				});
			} else {
				_INTERNAL_AstryxNetwork_Signals_Buffer
					.MakeClient()
					.__astryx_component_shared_remove.fire_to_server(instance, ctor as unknown as C_Component);
			}
		}
	};

	/** please dont touch this unless you are really sure that you want to fuck up my spaghetti code **/
	INTERNAL = new this.C_INTERNAL();

	Engine = new this.C_Engine(this);
	Network = Network;
	Components = new this.C_Components(this);
	Static = new this.C_Statics(this);
}

export type T_Astryx = {
	INTERNAL: InstanceType<C_AstryxMain["C_INTERNAL"]>;
	Engine: InstanceType<C_AstryxMain["C_Engine"]>;
	Network: typeof Network;
	Components: InstanceType<C_AstryxMain["C_Components"]>;
	Static: InstanceType<C_AstryxMain["C_Statics"]>;
};

export const Astryx = new C_AstryxMain();
