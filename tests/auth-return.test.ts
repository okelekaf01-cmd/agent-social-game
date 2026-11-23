import { describe, expect, it } from 'vitest';
import { parseAuthDestination } from '../clients/cocos/assets/scripts/net/AuthReturn.js';

describe('login return destinations', () => {
  it('returns only fixed in-app destinations and never carries another owner or URL', () => {
    expect(parseAuthDestination({kind:'agent'})).toEqual({kind:'agent'});
    expect(parseAuthDestination({kind:'social',page:'profile',owner:'other',url:'https://foreign.example'})).toEqual({kind:'social',page:'profile'});
    expect(parseAuthDestination({kind:'social',page:'letters',sessionId:'ses_example-1'})).toEqual({kind:'social',page:'letters',sessionId:'ses_example-1'});
    for(const input of [null,'https://foreign.example',{kind:'social',page:'https://foreign.example'},{kind:'social',page:'letters',sessionId:'../../private'},{kind:'url',url:'javascript:alert(1)'}])expect(parseAuthDestination(input)).toBeNull();
  });
});
