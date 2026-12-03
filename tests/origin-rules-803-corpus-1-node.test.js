// tests/origin-rules-803-corpus-1-node.test.js — TASK 803 check 5, part 1 of 4 (TASK 1117: tests/origin-rules-803-corpus.js, every 4th case of
// tests/fixtures/opfirst/): every corpus export, whole and partial, passes the Origin / Studio rules with no error and no warning.
import { runOriginRulesCorpus } from './origin-rules-803-corpus.js';

const { checks, files, partial } = runOriginRulesCorpus(0, 4);
console.log(`origin-rules-803-corpus-1-node: ${checks} checks passed (${files} export files checked, ${partial} partial)`);
