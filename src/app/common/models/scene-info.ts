//
// Datatype for <shng-server>:<port>/api/scenes
//

/** What a state of a scene does to an item: its path, the configured value, whether it learns, the learned value. */
export type SceneAction = [
  item: string,
  value: string,
  learn: boolean | string,
  learned: string | null,
];

export interface SceneValue {
  action_list: SceneAction[];
  action_name: string;
  action: string;
  [key: string]: unknown;
}

export interface SceneInfo {
  path: string;
  name: string;
  value_list: string[];
  scene_path: string[];
  values: SceneValue[];
}
