import { I_Lifecycle } from "../../core/types";

export type T_AttributeDecoratorOptions = {
	tag?: string;
	scope?: "local" | "shared";
};

export class C_Component<TInstance extends Instance = Instance> implements I_Lifecycle {
	static tag_object: T_AttributeDecoratorOptions = {
		tag: "",
	};

	public readonly data: T_AttributeDecoratorOptions;

	constructor(protected instance: TInstance, options?: T_AttributeDecoratorOptions) {
		this.data = options ?? { tag: "", scope: "local" };
	}

	OnInit(): void {}
}

export type T_ComponentBoundInstance<T extends C_Component> = T extends C_Component<infer TInstance>
	? TInstance
	: Instance;

export type T_ComponentClass<T extends C_Component = C_Component> = {
	new (instance: T_ComponentBoundInstance<T>, tag_object?: T_AttributeDecoratorOptions): T;
	tag_object: T_AttributeDecoratorOptions;
};
