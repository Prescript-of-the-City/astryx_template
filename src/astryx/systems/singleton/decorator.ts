import { T_ComponentClass, T_AttributeDecoratorOptions } from "../component";

export const ASTRYX_COMPONENT_TAG_KEY = "__astryx_component_tag";
export const ASTRYX_COMPONENT_SCOPE_KEY = "__astryx_component_scope";
export const ASTRYX_SINGLETON_KIND_KEY = "__astryx_singleton_kind";
export const ASTRYX_SINGLETON_DEPENDENCIES_KEY = "__astryx_singleton_dependencies";

export type T_SingletonKind = "controller" | "service";
type T_MetadataCtor = new (...args: unknown[]) => unknown;
type T_SingletonDecoratorArgs = {
	dependencies?: Array<T_MetadataCtor>;
};

export function Component(args: T_AttributeDecoratorOptions) {
	return function <T extends T_ComponentClass>(constructor: T) {
		constructor.tag_object = {
			tag: args.tag,
			scope: args.scope ?? "local",
		};
		constructor_as_record(constructor)[ASTRYX_COMPONENT_TAG_KEY] = args.tag;
		constructor_as_record(constructor)[ASTRYX_COMPONENT_SCOPE_KEY] = args.scope ?? "local";
		return constructor;
	};
}

export function Controller(args?: T_SingletonDecoratorArgs) {
	return function <T extends T_MetadataCtor>(constructor: T): T {
		const ctor_record = constructor_as_record(constructor);
		ctor_record[ASTRYX_SINGLETON_KIND_KEY] = "controller" as T_SingletonKind;
		ctor_record[ASTRYX_SINGLETON_DEPENDENCIES_KEY] = args?.dependencies ?? [];
		return constructor;
	};
}

export function Service(args?: T_SingletonDecoratorArgs) {
	return function <T extends T_MetadataCtor>(constructor: T): T {
		const ctor_record = constructor_as_record(constructor);
		ctor_record[ASTRYX_SINGLETON_KIND_KEY] = "service" as T_SingletonKind;
		ctor_record[ASTRYX_SINGLETON_DEPENDENCIES_KEY] = args?.dependencies ?? [];
		return constructor;
	};
}

function constructor_as_record<T>(constructor: T): Record<string, unknown> {
	return constructor as unknown as Record<string, unknown>;
}
