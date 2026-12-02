import { Network } from "./index";
import { C_Component } from "../component";
import { RunService } from "@rbxts/services";

interface ServerToClient {
	__astryx_component_shared(inst: Instance, comp: C_Component): void;
	__astryx_component_shared_remove(inst: Instance, comp: C_Component): void;
}

interface ClientToServer {}

export const _INTERNAL_AstryxNetwork_Signals_Buffer = Network.make_internal_signals<ServerToClient, ClientToServer>();

if (RunService.IsServer()) {
	_INTERNAL_AstryxNetwork_Signals_Buffer.MakeServer().__astryx_component_shared;
	_INTERNAL_AstryxNetwork_Signals_Buffer.MakeServer().__astryx_component_shared_remove;
}
