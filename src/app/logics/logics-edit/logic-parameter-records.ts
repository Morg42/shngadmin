import { ConfigParameter } from '../../common/models/interfaces';
import { ListRecord } from '../../common/models/record-list';

/** Parameter types whose value is not shown. */
const HIDDEN_TYPES: readonly (string | undefined)[] = ['password', 'hide-str', 'hide-int'];

const isSet = ({ value }: ConfigParameter) => value !== undefined && value !== null && value !== '';

function parameterRecord(parameter: ConfigParameter): ListRecord {
  const text = HIDDEN_TYPES.includes(parameter.type) ? '••••' : String(parameter.value);
  const plugin = parameter['plugin'];
  return {
    id: parameter.name,
    name: parameter.name,
    note: typeof plugin === 'string' ? plugin : undefined,
    muted: !isSet(parameter),
    value: isSet(parameter) ? text : undefined,
    fields: [],
  };
}

/**
 * Builds the records of the parameters that plugins define for a logic:
 * first those with a value, then the others.
 *
 * @param parameters parameters with their current values
 */
export function parameterRecords(parameters: readonly ConfigParameter[]): ListRecord[] {
  return [...parameters.filter(isSet), ...parameters.filter((p) => !isSet(p))].map(parameterRecord);
}
