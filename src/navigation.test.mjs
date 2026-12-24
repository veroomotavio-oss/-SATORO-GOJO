import test from 'node:test';import assert from 'node:assert/strict';
import {SECTIONS,nextSection,prevSection,swipeTarget,searchSections} from './navigation.mjs';
test('swipe right goes next, left previous, small swipe none',()=>{assert.equal(swipeTarget('/',80).route,'/discover');assert.equal(swipeTarget('/discover',-80).route,'/');assert.equal(swipeTarget('/',20),null)});
test('ends clamp',()=>{assert.equal(prevSection('/').route,'/');assert.equal(nextSection(SECTIONS.at(-1).route).route,SECTIONS.at(-1).route)});
test('search finds sections',()=>{assert.equal(searchSections('token')[0].route,'/connection');assert.equal(searchSections('').length,SECTIONS.length)});
