import { SceneInfo } from '../../common/models/scene-info';
import { sceneRecord } from './scene-records';

const translate = (key: string) => key;

const scene: SceneInfo = {
  path: 'room.scenes',
  name: 'Light',
  value_list: ['0', '1'],
  scene_path: [],
  values: [
    { action: '0', action_name: 'Off', action_list: [['room.level', '0', false, null]] },
    {
      action: '1',
      action_name: '',
      action_list: [
        ['room.level', '126', true, '130'],
        ['room.ct', '345', true, '345'],
        ['room.hue', '10', '', null],
      ],
    },
  ],
};

describe('sceneRecord', () => {
  it('has the path as name and the name of the scene below it', () => {
    expect(sceneRecord(scene, translate)).toMatchObject({
      id: 'room.scenes',
      name: 'room.scenes',
      note: 'Light',
    });
    expect(sceneRecord({ ...scene, name: '' }, translate).note).toBeUndefined();
  });

  it('has a section per state, headed by its number and name', () => {
    expect(sceneRecord(scene, translate).sections?.map((s) => s.heading)).toEqual(['0: Off', '1']);
  });

  it('shows the value of every item, with the learned one first', () => {
    expect(sceneRecord(scene, translate).sections?.[1].fields).toEqual([
      { label: 'room.level', value: '130 (default: 126) · SCENES.LEARN' },
      { label: 'room.ct', value: '345 · SCENES.LEARN' },
      { label: 'room.hue', value: '10' },
    ]);
  });
});
