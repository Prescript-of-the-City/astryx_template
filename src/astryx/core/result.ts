export enum E_ErrorKind {
	InvalidArgument = "InvalidArgument",
	AlreadyInitialized = "AlreadyInitialized",
	NotFound = "NotFound",
	WrongContext = "WrongContext",
	Runtime = "Runtime",
}

export type C_Result<T = void> = C_Error | C_Success<T>;

interface I_Result {
	output(): string;
}

export class C_Error implements I_Result {
	readonly kind: E_ErrorKind;
	readonly stack: string;

	constructor(private res: string, kind: E_ErrorKind = E_ErrorKind.Runtime) {
		this.kind = kind;
		this.stack = debug.traceback("", 2);
	}

	output(): string {
		return this.res;
	}
}

export class C_Success<T = void> implements I_Result {
	constructor(private res: string, public readonly value?: T) {}

	output(): string {
		return this.res;
	}
}

export function is_error(result: C_Result<unknown>): result is C_Error {
	return result instanceof C_Error;
}

export function is_success<T>(result: C_Result<T>): result is C_Success<T> {
	return result instanceof C_Success;
}
