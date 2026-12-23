declare const CM_BUILD_NETWORK: string;

export const network =
  typeof CM_BUILD_NETWORK !== 'undefined' && CM_BUILD_NETWORK === 'mainnet' ? 'mainnet' : 'regtest';

export function requireNetwork() {
  if (typeof CM_BUILD_NETWORK === 'undefined' || CM_BUILD_NETWORK !== network)
    throw new Error('Explicit ' + network + ' build required');
}
