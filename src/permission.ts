import { generatorFor, type Receiving } from './generators.ts';

export function publicDetails(data: Receiving) {
  const { receive, first, profile } = data;
  const selected = generatorFor(profile);
  if (
    typeof receive !== 'string' ||
    typeof first !== 'string' ||
    !selected.validReceiving(receive, first)
  )
    throw new Error('Disclosure denied');
  return Object.freeze({ ...selected.profile, receive });
}

export function disclosure(data: Receiving, approved: boolean) {
  if (approved !== true) throw new Error('Disclosure denied');
  return publicDetails(data);
}
