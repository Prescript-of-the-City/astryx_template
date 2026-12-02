import { ReplicatedStorage } from "@rbxts/services";
import { Astryx } from "astryx";

Astryx.Engine.Dawn({
	base_folder: script.Parent?.Parent as Folder,
	shared_components_folder: ReplicatedStorage.FindFirstChild("Typescript")?.WaitForChild(
		"SharedComponents",
	) as Folder,
});
