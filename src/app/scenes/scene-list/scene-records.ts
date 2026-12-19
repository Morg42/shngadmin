import { ListRecord, RecordField } from '../../common/models/record-list';
import { SceneAction, SceneInfo } from '../../common/models/scene-info';
import { Translate } from '../../common/utils/translate.utils';

/** Value an action sets: the learned one, if it differs from the configured one, with the latter behind it. */
export function sceneActionValue([, value, , learned]: SceneAction): string {
  return !learned || learned === value ? value : `${learned} (default: ${value})`;
}

/**
 * Builds the record of a scene: a section per state with the items it sets.
 *
 * @param scene entry of /api/scenes
 * @param translate translation function
 */
export function sceneRecord(scene: SceneInfo, translate: Translate): ListRecord {
  return {
    id: scene.path,
    name: scene.path,
    note: scene.name || undefined,
    fields: [],
    sections: scene.values.map((state) => ({
      heading: [state.action, state.action_name].filter(Boolean).join(': '),
      fields: state.action_list.map((action): RecordField => {
        const value = sceneActionValue(action);
        return {
          label: action[0],
          value: action[2] ? `${value} · ${translate('SCENES.LEARN')}` : value,
        };
      }),
    })),
  };
}
