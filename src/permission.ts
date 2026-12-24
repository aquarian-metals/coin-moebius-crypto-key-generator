import { generatorFor, type Receiving } from './generators.ts';

export function savedDetails(data: Receiving) {
  const { receive, first, profile, view } = data;
  const selected = generatorFor(profile);
  if (
    typeof receive !== 'string' ||
    typeof first !== 'string' ||
    !selected.validReceiving(receive, first, view)
  )
    throw new Error('Disclosure denied');
  return Object.freeze({ ...selected.profile, receive, ...(view === undefined ? {} : { view }) });
}

export function disclosure(data: Receiving, approved: boolean) {
  if (approved !== true) throw new Error('Disclosure denied');
  return savedDetails(data);
}
