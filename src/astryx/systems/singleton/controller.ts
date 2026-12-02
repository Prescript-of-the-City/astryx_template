import { I_Lifecycle } from "../../core/types";
import { C_Singleton } from ".";
import { T_Astryx } from "../../index";

export class C_Controller extends C_Singleton implements I_Lifecycle {
	constructor(protected engine: T_Astryx) {
		super();
	}

	OnInit(): void {}
}
