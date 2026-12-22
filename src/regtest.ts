declare const CM_BUILD_NETWORK: string;

export function requireRegtest() {
  if (typeof CM_BUILD_NETWORK === 'undefined' || CM_BUILD_NETWORK !== 'regtest')
    throw new Error('Explicit regtest build required');
}
