type T_NetworkSignalMap<S, C> = {
	[K in keyof (S & C)]: (S & C)[K] extends (...args: infer A extends unknown[]) => void ? I_Signal<A> : never;
};

type T_ServerSignal<A extends unknown[]> = Pick<
	I_Signal<A>,
	"connect_server" | "fire_to_client" | "fire_to_all_except_client" | "fire_to_all_clients"
>;

type T_ClientSignal<A extends unknown[]> = Pick<I_Signal<A>, "connect_client" | "fire_to_server">;

type T_NetworkServerSignalMap<S, C> = {
	[K in keyof (S & C)]: (S & C)[K] extends (...args: infer A extends unknown[]) => void ? T_ServerSignal<A> : never;
};

type T_NetworkClientSignalMap<S, C> = {
	[K in keyof (S & C)]: (S & C)[K] extends (...args: infer A extends unknown[]) => void ? T_ClientSignal<A> : never;
};

type T_NetworkSignalBuffer<S, C> = {
	MakeServer(): T_NetworkServerSignalMap<S, C>;
	MakeClient(): T_NetworkClientSignalMap<S, C>;
};

type T_NetworkFunctionMap<S, C> = {
	[K in keyof (S & C)]: (S & C)[K] extends (...args: infer A extends unknown[]) => void ? I_Function<A> : never;
};

interface I_InternalClientToServerSignals {
	EnsureSignal(name: string): void;
}

interface I_Signal<T extends unknown[]> {
	connect_server(callback: (plr: Player, ...args: T) => void): void;
	fire_to_client(player: Player, ...args: T): void;
	fire_to_all_except_client(player: Player, ...args: T): void;
	fire_to_all_clients(...args: T): void;
	connect_client(callback: (...args: T) => void): void;
	fire_to_server(...args: T): void;
}

interface I_Function<T extends unknown[]> {
	connect_server(callback: (player: Player, ...args: T) => void): void;
	connect_client(callback: (...args: T) => void): void;
	invoke_client(player: Player, ...args: T): void;
	invoke_all_except_client(player: Player, ...args: T): void;
	fire_to_server(...args: T): void;
}
