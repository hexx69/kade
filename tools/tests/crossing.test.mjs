import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import {crossingGap} from '../../src/world/crossing.ts';

test('predict a crossing ahead of the bumper on both axes',()=>{
  assert.equal(crossingGap(12,3,0,-2,1,0,10,1.5,2),10);
  assert.equal(crossingGap(-3,12,2,0,0,1,10,1.5,2),10);
  assert.equal(crossingGap(12,4.8,0,-2,1,0,10,1.5,5),7);
});
test('ignore people behind, receding, stationary, already clear or too far away',()=>{
  for(const [x,z,v] of [[-1,2,-1],[12,3,1],[12,3,0],[24,2,-4],[50,3,-1],[12,6,-1]])
    assert.equal(crossingGap(x,z,0,v,1,0,10,1.5,2),Infinity);
});
