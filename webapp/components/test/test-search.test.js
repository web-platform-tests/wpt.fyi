import { assert, fixtureSync, html, waitUntil } from '@open-wc/testing';
import sinon from 'sinon';
import { AllBrowserNames } from '../product-info.js';
import { TestSearch } from '../test-search.js';
import { waitingOn } from './util/helpers.js';

suite('<test-search>', () => {
  suite('Parser/interpreter', () => {
    const assertQueryParse = (query, structuredQuery) => {
      const G = TestSearch.QUERY_GRAMMAR;
      const S = TestSearch.QUERY_SEMANTICS;
      const p = G.match(query);
      assert.isTrue(p.succeeded(), p.message);
      assert.deepEqual(structuredQuery, S(p).eval());
    };

    const assertQueryFail = (query) => {
      const G = TestSearch.QUERY_GRAMMAR;
      const p = G.match(query);
      assert.isFalse(p.succeeded(), p.message);
    };

    test('empty query', () => {
      assertQueryParse('', {exists: [{pattern: ''}]});
    });

    suite('pattern queries', () => {
      suite('unquoted', () => {
        test('simple', () => {
          assertQueryParse('2dcontext', {exists: [{pattern: '2dcontext'}]});
        });

        test('simple test name', () => {
          assertQueryParse(
            '/2dcontext/building-paths/canvas_complexshapes_arcto_001.htm',
            {exists: [{pattern: '/2dcontext/building-paths/canvas_complexshapes_arcto_001.htm'}]}
          );
        });
      });

      suite('quoted', () => {
        test('simple', () => {
          assertQueryParse('"foo"', {exists: [{pattern: 'foo'}]});
        });

        test('simple test name', () => {
          assertQueryParse('"/foo.html"', {exists: [{pattern: '/foo.html'}]});
        });

        test('complex test name', () => {
          assertQueryParse('"/foo.html?exclude=(Document|window|HTML.*)"', {exists: [{pattern: '/foo.html?exclude=(Document|window|HTML.*)'}]});
        });
      });
    });

    suite('subtest queries', () => {
      test('unquoted', () => {
        assertQueryParse('subtest:idl_test', {exists: [{subtest: 'idl_test'}]});
      });

      test('quoted', () => {
        assertQueryParse('subtest:"idl_test setup"', {exists: [{subtest: 'idl_test setup'}]});
      });
    });

    suite('path queries', () => {
      test('simple path', () => {
        assertQueryParse('path:/dom/', {exists: [{path: '/dom/'}]});
      });

      test('quoted path', () => {
        assertQueryParse('path:"/foo.html?exclude=(Document|window|HTML.*)"', {exists: [{path: '/foo.html?exclude=(Document|window|HTML.*)'}]});
      });
    });

    suite('status queries', () => {
      suite('generic status', () => {
        test('status:missing', () => {
          assertQueryParse('status:missing', {exists: [{status: 'UNKNOWN'}]});
        });

        test('status negation', () => {
          assertQueryParse('status:!missing', {exists: [{status: {not: 'UNKNOWN'}}]});
        });

        test('case-insensitive status', () => {
          assertQueryParse('sTaTuS:UnKnOwN', {exists: [{status: 'UNKNOWN'}]});
        });

        test('status equality', () => {
          assertQueryParse('sTaTuS:oK', {exists: [{status: 'OK'}]});
        });

        test('status inequality', () => {
          assertQueryParse('StAtUs:!FaIl', {exists: [{status: {not: 'FAIL'}}]});
        });

        test('status precondition_failed', () => {
          assertQueryParse('StAtUs:!precondition_FAILED', {exists: [{status: {not: 'PRECONDITION_FAILED'}}]});
        });
      });

      suite('browser-specific status', () => {
        test('all known browsers parse correctly', () => {
          for (const browser of AllBrowserNames) {
            assertQueryParse(browser + ':ok', {exists: [{product: browser, status: 'OK'}]});
          }
        });

        test('unknown browsers fail to parse', () => {
          assertQueryFail('darkmatter:ok');
        });

        test('browser status is case-insensitive', () => {
          assertQueryParse('cHrOmE:oK', {exists: [{product: 'chrome', status: 'OK'}]});
        });

        test('versioned browser', () => {
          assertQueryParse('chrome-64:fail', {exists: [{product: 'chrome-64', status: 'FAIL'}]});
        });

        test('full browser version', () => {
          assertQueryParse('chrome-146.0.7655.0:fail', {exists: [{product: 'chrome-146.0.7655.0', status: 'FAIL'}]});
        });

        test('browser version with space', () => {
          assertQueryFail('safari-235 preview:fail');
        });

        test('status inequality', () => {
          assertQueryParse('sAfArI:!FaIl', {exists: [{product: 'safari', status: {not: 'FAIL'}}]});
        });
      });

      suite('status with patterns and combinations', () => {
        test('pattern and status (implicit and)', () => {
          assertQueryParse('cssom firefox:timeout', {
            exists: [
              {pattern: 'cssom'},
              {product: 'firefox', status: 'TIMEOUT'},
            ],
          });
        });

        test('pattern and status with AND operator', () => {
          assertQueryParse('cssom AND firefox:timeout', {
            exists: [{
              and: [
                {pattern: 'cssom'},
                {product: 'firefox', status: 'TIMEOUT'},
              ]
            }],
          });
        });

        test('pattern and status with & operator', () => {
          assertQueryParse('cssom & firefox:timeout', {
            exists: [{
              and: [
                {pattern: 'cssom'},
                {product: 'firefox', status: 'TIMEOUT'},
              ]
            }],
          });
        });
      });
    });

    suite('operators & precedence', () => {
      test('OR operator with pattern and status', () => {
        assertQueryParse('cssom or firefox:timeout', {
          exists: [{
            or: [
              {pattern: 'cssom'},
              {product: 'firefox', status: 'TIMEOUT'},
            ]
          }],
        });
      });

      test('implicit and, or', () => {
        assertQueryParse('a b or c', {
          exists: [
            {pattern: 'a'},
            {
              or: [
                {pattern: 'b'},
                {pattern: 'c'},
              ],
            },
          ],
        });
      });

      test('nested or/and with status neq', () => {
        assertQueryParse('(chrome:pass or edge:pass) (firefox:!pass and firefox:!ok)', {
          exists: [
            {
              or: [
                {product: 'chrome', status: 'PASS'},
                {product: 'edge', status: 'PASS'},
              ]
            },
            {
              and: [
                {product: 'firefox', status: { not: 'PASS'} },
                {product: 'firefox', status: { not: 'OK'} },
              ],
            },
          ]
        });
      });

      test('explicit and, or (and > or precedence)', () => {
        assertQueryParse('a and b or c', {
          exists: [{
            or: [
              {
                and: [
                  {pattern: 'a'},
                  {pattern: 'b'},
                ],
              },
              {pattern: 'c'},
            ],
          }]
        });
      });

      suite('parentheses for precedence override', () => {
        test('parens: a and (b or c)', () => {
          assertQueryParse('a and ( b or c )', {
            exists: [{
              and: [
                {pattern: 'a'},
                {
                  or: [
                    {pattern: 'b'},
                    {pattern: 'c'},
                  ],
                },
              ],
            }]
          });
        });

        test('parens: a or (b and c)', () => {
          assertQueryParse('a or ( b and c )', {
            exists: [{
              or: [
                {pattern: 'a'},
                {
                  and: [
                    {pattern: 'b'},
                    {pattern: 'c'},
                  ],
                },
              ],
            }],
          });
        });
      });

      test('complex: or of and of and', () => {
        assertQueryParse('firefox:pass a | chrome:fail and ( b & c )', {
          exists: [
            {product: 'firefox', status: 'PASS'},
            {
              or: [
                {pattern: 'a'},
                {
                  and: [
                    {product: 'chrome', status: 'FAIL'},
                    {
                      and: [
                        {pattern: 'b'},
                        {pattern: 'c'},
                      ],
                    },
                  ],
                },
              ],
            },
          ]
        });
      });
    });

    suite('negation', () => {
      suite('expression-level negation', () => {
        test('complex and with negated parenthesized or', () => {
          assertQueryParse(
            'chrome:pass (!(firefox:pass or firefox:ok) and !(safari:pass or safari:ok) and !(edge:pass or edge:ok))',
            {
              exists: [
                {product: 'chrome', status: 'PASS'},
                {
                  and: ['firefox','safari','edge'].map(b => {
                    return {
                      not: {
                        or: [
                          {product: b, status: 'PASS'},
                          {product: b, status: 'OK'},
                        ]
                      }
                    };
                  })
                },
              ]
            }
          );
        });

        test('test status and not link', () => {
          assertQueryParse('firefox:timeout & not link:chromium.bug', {
            exists: [{
              and: [
                {product: 'firefox', status: 'TIMEOUT'},
                {not: {link: 'chromium.bug'}},
              ]
            }],
          });
        });

        test('exists(test status and not link)', () => {
          assertQueryParse('exists(firefox:timeout & not link:chromium.bug)', {
            exists: [
              {
                and: [
                  { product: 'firefox', status: 'TIMEOUT' },
                  {
                    not:
                    { link: 'chromium.bug' },
                  },
                ],
              }],
          });
        });
      });

      suite('root query (Q-level) negation', () => {
        test('not all', () => {
          assertQueryParse('not all(status:PASS)', {not: {all: [{status: 'PASS'}]}});
        });

        test('! shorthand', () => {
          assertQueryParse('!all(status:PASS)', {not: {all: [{status: 'PASS'}]}});
        });

        test('not count', () => {
          assertQueryParse('not count:2(status:PASS)', {not: {count: 2, where: {status: 'PASS'}}});
        });

        test('! on sequential', () => {
          assertQueryParse('!seq(status:PASS status:FAIL)', {not: {sequential: [{status: 'PASS'}, {status: 'FAIL'}]}});
        });

        test('not exists', () => {
          assertQueryParse('not exists(status:PASS)', {not: {exists: [{status: 'PASS'}]}});
        });

        test('combining negated queries with or', () => {
          assertQueryParse('not all(status:PASS) or not all(status:OK)', {
            or: [
              {not: {all: [{status: 'PASS'}]}},
              {not: {all: [{status: 'OK'}]}}
            ]
          });
        });

        test('not none query', () => {
          assertQueryParse('not none(status:fail)', {not: {none: [{status: 'FAIL'}]}});
        });

        test('not query in and expression', () => {
          assertQueryParse('not all(status:pass) and status:fail', {
            and: [
              {not: {all: [{status: 'PASS'}]}},
              {exists: [{status: 'FAIL'}]}
            ]
          });
        });

        test('multiple negations with and/or', () => {
          assertQueryParse('!all(status:pass) and !none(status:fail)', {
            and: [
              {not: {all: [{status: 'PASS'}]}},
              {not: {none: [{status: 'FAIL'}]}}
            ]
          });
        });
      });
    });

    suite('implicit exists behavior', () => {
      suite('with operators', () => {
        test('with simple and operator', () => {
          assertQueryParse('a and b', {exists: [{and: [{pattern: 'a'}, {pattern: 'b'}]}]});
        });

        test('with parenthesized or and fragment', () => {
          assertQueryParse('(a or b) and c', {
            exists: [{
              and: [
                {or: [{pattern: 'a'}, {pattern: 'b'}]},
                {pattern: 'c'}
              ]
            }]
          });
        });

        test('(status:pass) and (status:!fail)', () => {
          assertQueryParse('(status:pass) and (status:!fail)', {
            exists: [{
              and: [
                {status: 'PASS'},
                {status: {not: 'FAIL'}}
              ]
            }]
          });
        });
      });

      suite('with negation', () => {
        test('with parenthesized fragment negation', () => {
          assertQueryParse('(status:!fail)', {exists: [{status: {not: 'FAIL'}}]});
        });

        test('mixing fragment negation and positive status', () => {
          assertQueryParse('(status:!fail) and status:pass', {
            exists: [{
              and: [
                {status: {not: 'FAIL'}},
                {status: 'PASS'}
              ]
            }]
          });
        });

        test('not with parenthesized implicit exists', () => {
          assertQueryParse('not (status:pass)', {exists: [{not: {status: 'PASS'}}]});
        });

        test('! shorthand with parenthesized implicit exists', () => {
          assertQueryParse('!(status:pass)', {exists: [{not: {status: 'PASS'}}]});
        });
      });

      suite('with parentheses and precedence', () => {
        test('bare not operator creates exists with negated fragment', () => {
          assertQueryParse('not status:fail', {exists: [{not: {status: 'FAIL'}}]});
        });

        test('double parentheses', () => {
          assertQueryParse('((status:pass))', {exists: [{status: 'PASS'}]});
        });

        test('(status:PASS)', () => {
          assertQueryParse('(status:PASS)', {
            exists: [{status: 'PASS'}],
          });
        });

        test('with (a and b) or c', () => {
          assertQueryParse('(a and b) or c', {
            exists: [{
              or: [
                {and: [{pattern: 'a'}, {pattern: 'b'}]},
                {pattern: 'c'}
              ]
            }]
          });
        });
      });

      suite('mixed implicit and explicit exists', () => {
        test('mixing explicit and implicit exists with and', () => {
          assertQueryParse('status:pass and exists(status:fail)', {
            exists: [{
              and: [
                {status: 'PASS'},
                {status: 'FAIL'}
              ]
            }]
          });
        });

        test('mixing implicit and explicit exists with or', () => {
          assertQueryParse('status:pass or exists(status:fail)', {
            exists: [{
              or: [
                {status: 'PASS'},
                {status: 'FAIL'}
              ]
            }]
          });
        });
      });
    });

    suite('root queries (Q-level)', () => {
      test('exists', () => {
        assertQueryParse('exists(status:PASS)', {
          exists: [{status: 'PASS'}],
        });
      });

      test('all', () => {
        assertQueryParse('all(status:!PASS status:!OK)', {
          all: [
            {status: {not: 'PASS'} },
            {status: {not: 'OK'} },
          ],
        });
      });

      test('none', () => {
        assertQueryParse('none(status:PASS or status:OK)', {
          none: [{
            or: [
              {status: 'PASS'},
              {status: 'OK'},
            ]
          }],
        });
      });

      suite('sequential', () => {
        test('simple flip-flopping', () => {
          // A pass turning into a fail on the next run, and a non-pass turning to a pass on the next run.
          assertQueryParse('seq(status:PASS status:!PASS)', {
            sequential: [
              {status: 'PASS'},
              {status: {not: 'PASS'} },
            ]
          });
        });

        test('complex flip-flopping', () => {
          // A pass turning into a fail on the next run, and a non-pass turning to a pass on the next run.
          assertQueryParse('seq((status:!PASS and status:!OK) (status:PASS or status:OK)) seq((status:PASS or status:OK) (status:!PASS and status:!OK))', {
            and: [
              { sequential: [
                {
                  and: [
                    {status: {not: 'PASS'}},
                    {status: {not: 'OK'}},
                  ],
                },
                { or: [{status: 'PASS'}, {status: 'OK'}] },
              ]},
              { sequential: [
                { or: [{status: 'PASS'}, {status: 'OK'}] },
                {
                  and: [
                    {status: {not: 'PASS'}},
                    {status: {not: 'OK'}},
                  ],
                },
              ]},
            ],
          });
        });
      });

      suite('count', () => {
        test('count:5 with or', () => {
          assertQueryParse('count:5(status:PASS or status:OK)', {
            count: 5,
            where: {
              or: [{status: 'PASS'}, {status: 'OK'}],
            },
          });
        });
        for (const [atom, count] of [['three', 3], ['two', 2], ['one', 1]]) {
          const query = `${atom}(status:!PASS and status:!OK)`;
          test(query, () => {
            assertQueryParse(query, {
              count,
              where: {
                and: [{status: {not: 'PASS'}}, {status: {not: 'OK'}}],
              },
            });
          });
        }

        test('count=5(status:PASS)', () => {
          assertQueryParse('count=5(status:PASS)', { count: 5, where: {status: 'PASS' }});
        });

        test('count>1(status:PASS)', () => {
          assertQueryParse('count>1(status:PASS)', { moreThan: 1, where: {status: 'PASS' }});
        });

        test('count>=2(status:PASS)', () => {
          assertQueryParse('count>=2(status:PASS)', { moreThan: 1, where: {status: 'PASS' }});
        });

        test('count<3(status:PASS)', () => {
          assertQueryParse('count<3(status:PASS)', { lessThan: 3, where: {status: 'PASS' }});
        });

        test('count<=2(status:PASS)', () => {
          assertQueryParse('count<=2(status:PASS)', { lessThan: 3, where: {status: 'PASS' }});
        });

        test('count:=5(status:PASS)', () => {
          assertQueryParse('count:=5(status:PASS)', { count: 5, where: {status: 'PASS' }});
        });

        test('count:>1(status:PASS)', () => {
          assertQueryParse('count:>1(status:PASS)', { moreThan: 1, where: {status: 'PASS' }});
        });

        test('count:>=2(status:PASS)', () => {
          assertQueryParse('count:>=2(status:PASS)', { moreThan: 1, where: {status: 'PASS' }});
        });

        test('count:<3(status:PASS)', () => {
          assertQueryParse('count:<3(status:PASS)', { lessThan: 3, where: {status: 'PASS' }});
        });

        test('count:<=2(status:PASS)', () => {
          assertQueryParse('count:<=2(status:PASS)', { lessThan: 3, where: {status: 'PASS' }});
        });
      });

      suite('multi-root queries', () => {
        test('none and count', () => {
          assertQueryParse('none(status:missing) count>0(status:!pass)', {
            and: [
              { none: [{ status: 'UNKNOWN' }] },
              { moreThan: 0, where: { status: { not: 'PASS' } } },
            ]
          });
        });

        test('all or none', () => {
          assertQueryParse('all(status:pass) or none(status:pass)', {
            or: [
              { all: [{ status: 'PASS' }] },
              { none: [{ status: 'PASS' }] },
            ]
          });
        });

        test('pattern and all', () => {
          assertQueryParse('idlharness all(status:fail)', {
            and: [
              { exists: [{ pattern: 'idlharness' }] },
              { all: [{ status: 'FAIL' }] },
            ]
          });
        });

        test('pattern with and all', () => {
          assertQueryParse('2dcontext and all(status:fail)', {
            and: [
              { exists: [{ pattern: '2dcontext' }] },
              { all: [{ status: 'FAIL' }] },
            ]
          });
        });
      });

      suite('parenthesized roots', () => {
        test('all', () => {
          assertQueryParse('(all(status:PASS))', {all: [{status: 'PASS'}]});
        });

        test('exists', () => {
          assertQueryParse('(exists(status:PASS))', {exists: [{status: 'PASS'}]});
        });

        test('implicit-exists and explicit-exists', () => {
          assertQueryParse('(path:/css and exists(display contents))', {
            and: [
              {exists: [{path: '/css'}]},
              {exists: [{pattern: 'display'}, {pattern: 'contents'}]},
            ],
          });
        });

        test('(all) or (none)', () => {
          assertQueryParse('(all(status:PASS)) or (none(status:FAIL))', {
            or: [
              {all: [{status: 'PASS'}]},
              {none: [{status: 'FAIL'}]},
            ],
          });
        });

        test('implicit-exists with implicit-and', () => {
          assertQueryParse('(foo bar)', {
            exists: [{pattern: 'foo'}, {pattern: 'bar'}],
          });
        });

        test('count and none with implicit-and', () => {
          assertQueryParse('(count:2(status:PASS) none(status:FAIL))', {
            and: [
              {count: 2, where: {status: 'PASS'}},
              {none: [{status: 'FAIL'}]},
            ],
          });
        });

        test('count', () => {
          assertQueryParse('(count:2(status:pass))', {
            count: 2,
            where: {status: 'PASS'},
          });
        });

        test('none', () => {
          assertQueryParse('(none(status:fail))', {
            none: [{status: 'FAIL'}],
          });
        });

        test('seq', () => {
          assertQueryParse('(seq(status:pass status:fail))', {
            sequential: [{status: 'PASS'}, {status: 'FAIL'}],
          });
        });

        test('double parentheses', () => {
          assertQueryParse('((all(status:pass)))', {
            all: [{status: 'PASS'}],
          });
        });
      });
    });

    suite('metadata queries', () => {
      suite('is queries', () => {
        test('is:different', () => {
          assertQueryParse('is:different', {
            exists: [{ is: 'different' }]
          });
        });

        test('is:tentative', () => {
          assertQueryParse('is:tentative', {
            exists: [{ is: 'tentative' }]
          });
        });

        test('is:optional', () => {
          assertQueryParse('is:optional', {
            exists: [{ is: 'optional' }]
          });
        });
      });

      suite('link searches', () => {
        test('simple link:2dcontext', () => {
          assertQueryParse('link:2dcontext', {exists: [{link: '2dcontext'}]});
        });

        test('link:issues.chromium.org/issues/', () => {
          assertQueryParse(
            'link:issues.chromium.org/issues/',
            {exists: [{link: 'issues.chromium.org/issues/'}]}
          );
        });

        test('test status link: firefox first', () => {
          assertQueryParse('firefox:timeout link:chromium.bug', {
            exists: [
              {product: 'firefox', status: 'TIMEOUT'},
              {link: 'chromium.bug'},
            ],
          });
        });

        test('test status link: link first', () => {
          assertQueryParse('link:chromium.bug firefox:timeout', {
            exists: [
              {link: 'chromium.bug'},
              {product: 'firefox', status: 'TIMEOUT'},
            ],
          });
        });
      });

      test('simple triaged search', () => {
        assertQueryParse('triaged:chrome', { exists: [{ triaged: 'chrome' }] });
      });

      test('test status and triaged', () => {
        assertQueryParse('firefox:timeout triaged:firefox', {
          exists: [
            { product: 'firefox', status: 'TIMEOUT' },
            { triaged: 'firefox' },
          ],
        });
      });

      test('test-level triaged search', () => {
        assertQueryParse('triaged:test-issue', { exists: [{ triaged: '' }] });
      });

      test('metadata label search', () => {
        assertQueryParse('label:interop123', { exists: [{ label: 'interop123' }] });
      });

      test('web feature search', () => {
        assertQueryParse('feature:grid', { exists: [{ feature: 'grid' }] });
      });
    });

    suite('keywords in context', () => {
      // Keywords that take parentheses immediately
      const directParenKeywords = ['all', 'none', 'seq', 'exists'];

      // Expand via CountSpecifier to "KEYWORD" "(" Exp ")"
      // This means the opening parenthesis is a different token
      const countShortcutKeywords = ['one', 'two', 'three'];

      // Has an argument before (
      const countWithSpecifier = ['count'];

      // Keywords that take colons
      const colonKeywords = ['status', 'path', 'link', 'triaged', 'label', 'feature', 'is', 'subtest', ...AllBrowserNames];

      // Operators
      const operatorKeywords = ['and', 'or', 'not'];

      // Combined list of all keywords
      const keywords = directParenKeywords
        .concat(countShortcutKeywords)
        .concat(countWithSpecifier)
        .concat(colonKeywords)
        .concat(operatorKeywords);

      suite('nested root queries', () => {
        for (const keyword of directParenKeywords) {
          if (keyword === 'seq') {
            // seq is tested below
            continue;
          }
          test(`nested ${keyword}`, () => {
            // Keywords cannot appear as bare patterns in the new grammar
            assertQueryFail(`${keyword}(status:pass and ${keyword}(status:fail))`);
          });
        }

        test('nested seq', () => {
          // seq keyword cannot appear as bare pattern even inside seq()
          assertQueryFail('seq(status:pass seq(status:fail))');
        });

        for (const keyword of countShortcutKeywords) {
          test(`nested ${keyword} fails (locked in CountSpecifier)`, () => {
            assertQueryFail(`${keyword}(status:pass and ${keyword}(status:fail))`);
          });
        }

        test('nested count fails (requires specifier syntax)', () => {
          assertQueryFail('count(status:pass and count(status:fail))');
        });
      });

      for (const rootKeyword of directParenKeywords) {
        suite(`in ${rootKeyword}() context`, () => {
          for (const keyword of keywords) {
            test(`${keyword} in ${rootKeyword}()`, () => {
              assertQueryFail(`${rootKeyword}(${keyword})`);
            });
          }
        });
      }

      suite('in count() context', () => {
        for (const keyword of keywords) {
          test(`${keyword} in count:1()`, () => {
            assertQueryFail(`count:1(${keyword})`);
          });
        }
      });

      suite('in implicit patterns with operators', () => {
        for (const operator of ['and', 'or']) {
          for (const keyword of colonKeywords) {
            test(`${keyword} ${operator} pattern`, () => {
              assertQueryFail(`${keyword} ${operator} foo`);
            });

            test(`pattern ${operator} ${keyword}`, () => {
              assertQueryFail(`foo ${operator} ${keyword}`);
            });
          }
        }
      });

      suite('in parenthesized implicit patterns', () => {
        test('(keyword)', () => {
          assertQueryFail('(status)');
        });

        test('(keyword or pattern)', () => {
          assertQueryFail('(status or foo)');
        });

        test('(pattern and keyword)', () => {
          assertQueryFail('(foo and path)');
        });

        test('(keyword and pattern)', () => {
          assertQueryFail('(status and foo)');
        });
      });

      const rootQueryTests = [
        {
          name: 'all()',
          query: 'all(status:pass)',
          keyword: 'status',
          result: {all: [{status: 'PASS'}]}
        },
        {
          name: 'none()',
          query: 'none(status:fail)',
          keyword: 'path',
          result: {none: [{status: 'FAIL'}]}
        },
        {
          name: 'seq()',
          query: 'seq(status:pass status:fail)',
          keyword: 'chrome',
          result: {sequential: [{status: 'PASS'}, {status: 'FAIL'}]}
        },
        {
          name: 'count()',
          query: 'count:1(status:pass)',
          keyword: 'all',
          result: {count: 1, where: {status: 'PASS'}}
        }
      ];

      suite('keyword before root queries', () => {
        for (const testCase of rootQueryTests) {
          test(`keyword before ${testCase.name}`, () => {
            assertQueryFail(`${testCase.keyword} ${testCase.query}`);
          });
        }
      });

      suite('keyword after root queries', () => {
        for (const testCase of rootQueryTests) {
          test(`${testCase.name} followed by keyword`, () => {
            assertQueryFail(`${testCase.query} ${testCase.keyword}`);
          });
        }
      });

      suite('keyword in complex nested expressions', () => {
        test('(keyword in nested and)', () => {
          assertQueryFail('(foo and (bar and status))');
        });

        test('(keyword in nested or)', () => {
          assertQueryFail('(foo or (bar or path))');
        });

        test('! operator on keyword', () => {
          assertQueryFail('!status');
        });

        test('not operator on keyword', () => {
          assertQueryFail('not status');
        });
      });

      suite('quoted keywords', () => {
        test('quoted keyword as pattern', () => {
          assertQueryParse('"status"', {exists: [{pattern: 'status'}]});
        });

        test('quoted keyword in exists()', () => {
          assertQueryParse('exists("status")', {exists: [{pattern: 'status'}]});
        });

        test('quoted keyword in all()', () => {
          assertQueryParse('all("path")', {all: [{pattern: 'path'}]});
        });

        test('quoted keyword with operators', () => {
          assertQueryParse('foo and "status"', {exists: [{and: [{pattern: 'foo'}, {pattern: 'status'}]}]});
        });

        test('quoted browser name', () => {
          assertQueryParse('"chrome"', {exists: [{pattern: 'chrome'}]});
        });
      });

      // Keywords are only reserved as whole words: a pattern that merely
      // starts with one is still a pattern (#5203).
      suite('patterns that start with a keyword', () => {
        const patterns = [
          // Browser names.
          'flow-start', 'flow-end', 'flowchart', 'edge-cases', 'chrome-extension', 'servo-only',
          'safari_quirks', 'chrome_android2', 'node.json',
          // Root query and count keywords.
          'allow-headers', 'nonempty', 'existsSync', 'sequence', 'counter-style', 'oneline',
          'twophase', 'threejs',
          // Field keywords.
          'statusText', 'subtests', 'pathname', 'linked', 'triaged-tests', 'labels', 'features',
          'isolation',
          // Operators.
          'android', 'origin', 'nothing', 'notifications',
        ];
        for (const pattern of patterns) {
          test(pattern, () => {
            assertQueryParse(pattern, {exists: [{pattern}]});
          });
        }

        test('upper case', () => {
          assertQueryParse('Flow-Start', {exists: [{pattern: 'Flow-Start'}]});
        });

        test('with other patterns and operators', () => {
          assertQueryParse('flow-start or counter-style and isolation', {
            exists: [{
              or: [
                {pattern: 'flow-start'},
                {and: [{pattern: 'counter-style'}, {pattern: 'isolation'}]},
              ],
            }],
          });
        });

        test('next to keywords', () => {
          assertQueryParse('not flow-start', {exists: [{not: {pattern: 'flow-start'}}]});
          assertQueryParse('!notifications', {exists: [{not: {pattern: 'notifications'}}]});
          assertQueryParse('edge-cases edge:pass', {
            exists: [{pattern: 'edge-cases'}, {product: 'edge', status: 'PASS'}],
          });
          assertQueryParse('all(flow-start)', {all: [{pattern: 'flow-start'}]});
        });

        test('after another pattern', () => {
          assertQueryParse('webxr android', {exists: [{pattern: 'webxr'}, {pattern: 'android'}]});
          assertQueryParse('cors origin', {exists: [{pattern: 'cors'}, {pattern: 'origin'}]});
          assertQueryParse('css notifications', {exists: [{pattern: 'css'}, {pattern: 'notifications'}]});
        });

        test('keywords on their own are still reserved', () => {
          for (const keyword of ['flow', 'edge', 'all', 'count', 'status', 'is', 'not', 'and', 'or']) {
            assertQueryFail(keyword);
          }
        });
      });
    });
  });
  suite('TestSearch.prototype.*', () => {
    suite('async latchQuery()', () => {
      let search_fixture;

      setup(() => {
        search_fixture = fixtureSync(html`<test-search></test-search>`);
      });

      test('does not lowerCase', () => {
        search_fixture.queryInput = 'a'; // First set triggers early return (oldQuery=undefined)
        search_fixture.queryInput = 'shadow-dom/DocumentOrShadowRoot-prototype-elementFromPoint.html';
        return waitingOn(() => search_fixture.structuredQuery)
          .then(() => {
            assert.deepEqual(search_fixture.structuredQuery, {
              exists: [{ pattern: 'shadow-dom/DocumentOrShadowRoot-prototype-elementFromPoint.html' }]
            });
          });
      });
    });

    suite('queryUpdated()', () => {
      test('clears the structured query when the query fails to parse', () => {
        const search = fixtureSync(html`<test-search></test-search>`);
        search.query = 'css';
        assert.deepEqual(search.structuredQuery, {exists: [{pattern: 'css'}]});
        // A query that doesn't parse mustn't keep the previous structured query,
        // or the previous search's results would be shown for it.
        search.query = 'chrome';
        assert.isNull(search.structuredQuery);
      });
    });
  });

  suite('tooltip', () => {
    test('shows the Enter hint above the query while the query has focus', async() => {
      const search = fixtureSync(html`<test-search></test-search>`);
      await search.updateComplete;
      const tooltip = search.shadowRoot.querySelector('wpt-tooltip');
      assert.equal(tooltip.position, 'top');
      assert.isTrue(tooltip.manualMode);
      assert.include(tooltip.textContent, 'Press <Enter> to commit query');
      const query = search.shadowRoot.querySelector('.query');
      query.dispatchEvent(new FocusEvent('focus'));
      assert.isTrue(tooltip.matches(':popover-open'), 'shown on focus');
      query.dispatchEvent(new FocusEvent('blur'));
      assert.isFalse(tooltip.matches(':popover-open'), 'hidden on blur');
    });
  });
});

// The element's behavior, as wpt-app uses it. (The tests await updateComplete,
// which Polymer elements don't have, so that they run on both.)
suite('<test-search> element', () => {
  let sandbox;

  setup(() => {
    sandbox = sinon.createSandbox();
  });

  teardown(() => {
    sandbox.restore();
  });

  function input(el) {
    return el.shadowRoot.querySelector('.query');
  }

  function options(el) {
    return [...el.shadowRoot.querySelectorAll('datalist option')].map(o => o.getAttribute('value'));
  }

  function type(el, value) {
    input(el).value = value;
    input(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  }

  test('starts from its query attribute', async() => {
    const el = fixtureSync(html`<test-search query="c"></test-search>`);
    await el.updateComplete;
    assert.equal(el.query, 'c');
    assert.equal(el.queryInput, 'c');
    assert.deepEqual(el.structuredQuery, { exists: [{ pattern: 'c' }] });
    assert.equal(input(el).value, 'c');
    assert.equal(input(el).placeholder, 'Search test files, like \'cors/allow-headers.htm\', then press <Enter>');
    assert.deepEqual(options(el), []);
  });

  test('ignores setting query to the same value', async() => {
    const el = fixtureSync(html`<test-search></test-search>`);
    el.query = 'css';
    await el.updateComplete;
    const sq = el.structuredQuery;
    el.queryInput = 'typing';
    el.query = 'css';
    assert.strictEqual(el.structuredQuery, sq);
    assert.equal(el.queryInput, 'typing');
  });

  test('fires query-changed, query-input-changed and structured-query-changed', async() => {
    const el = fixtureSync(html`<test-search></test-search>`);
    await el.updateComplete;
    const events = [];
    for (const type of ['query-changed', 'query-input-changed', 'structured-query-changed']) {
      el.addEventListener(type, e => events.push([type, e.detail.value, e.bubbles]));
    }
    el.query = 'dom';
    await waitUntil(() => events.length === 3, 'three events');
    assert.deepEqual(events.map(e => e[0]).sort(),
      ['query-changed', 'query-input-changed', 'structured-query-changed']);
    const byType = Object.fromEntries(events.map(e => [e[0], e]));
    assert.equal(byType['query-changed'][1], 'dom');
    assert.equal(byType['query-input-changed'][1], 'dom');
    assert.strictEqual(byType['structured-query-changed'][1], el.structuredQuery);
    assert.isTrue(events.every(e => !e[2]), 'they don\'t bubble');
  });

  test('shows the query in the box, and takes the typed query after half a second', async() => {
    const el = fixtureSync(html`<test-search></test-search>`);
    el.query = 'css';
    await el.updateComplete;
    assert.equal(input(el).value, 'css');
    const clock = sandbox.useFakeTimers();
    type(el, 'dom');
    assert.equal(el.queryInput, 'dom');
    assert.equal(el.query, 'css');
    clock.tick(499);
    assert.equal(el.query, 'css');
    clock.tick(1);
    assert.equal(el.query, 'dom');
    assert.deepEqual(el.structuredQuery, { exists: [{ pattern: 'dom' }] });
  });

  test('commits the typed query on Enter, and stops Tab', async() => {
    const el = fixtureSync(html`<test-search></test-search>`);
    await el.updateComplete;
    const commits = [];
    el.addEventListener('commit', e => commits.push(e.detail));
    input(el).focus();
    type(el, 'cloneNode');
    input(el).dispatchEvent(new KeyboardEvent('keyup', { keyCode: 13 }));
    assert.deepEqual(commits, [{ query: 'cloneNode', structuredQuery: { exists: [{ pattern: 'cloneNode' }] } }]);
    assert.isFalse(el.shadowRoot.activeElement === input(el));
    const tab = new KeyboardEvent('keydown', { keyCode: 9, cancelable: true });
    input(el).dispatchEvent(tab);
    assert.isTrue(tab.defaultPrevented);
    const other = new KeyboardEvent('keydown', { keyCode: 65, cancelable: true });
    input(el).dispatchEvent(other);
    assert.isFalse(other.defaultPrevented);
  });

  test('suggests matching test paths once the query or the paths change', async() => {
    const el = fixtureSync(html`<test-search></test-search>`);
    await el.updateComplete;
    assert.deepEqual(options(el), []);
    el.testPaths = new Set(['/css/a.html', '/dom/b.html', '/dom/nodes/c.html']);
    el.query = 'dom';
    await el.updateComplete;
    assert.deepEqual(options(el), ['/dom/b.html', '/dom/nodes/c.html']);
    el.query = 'chrome:p';
    await el.updateComplete;
    assert.deepEqual(options(el), ['chrome:pass', 'chrome:precondition_failed']);
  });

  test('reports a picked test path, but not a picked atom', async() => {
    const el = fixtureSync(html`<test-search></test-search>`);
    await el.updateComplete;
    el.testPaths = new Set(['/dom/b.html']);
    el.query = 'dom';
    await el.updateComplete;
    const picks = [];
    el.addEventListener('autocomplete', e => picks.push(e.detail));
    input(el).value = '/dom/b.html';
    input(el).dispatchEvent(new Event('change'));
    assert.deepEqual(picks, [{ path: '/dom/b.html' }]);
    el.query = 'status';
    await el.updateComplete;
    input(el).value = 'status:';
    input(el).dispatchEvent(new Event('change'));
    assert.lengthOf(picks, 1);
  });

  test('clear() empties the query', async() => {
    const el = fixtureSync(html`<test-search></test-search>`);
    el.query = 'css';
    await el.updateComplete;
    el.clear();
    assert.equal(el.query, '');
    assert.equal(el.queryInput, '');
    assert.isNull(el.structuredQuery);
    await el.updateComplete;
    assert.equal(input(el).value, '');
  });

  test('clear() empties the input even when cleared in the same turn after typing into an empty box', async() => {
    const el = fixtureSync(html`<test-search></test-search>`);
    await el.updateComplete;
    // Mirrors selecting a datalist autocomplete entry on an empty box where
    // <wpt-app> synchronously calls clear() before Lit renders the input value.
    type(el, '/dom/b.html');
    el.clear();
    await el.updateComplete;
    assert.equal(el.query, '');
    assert.equal(el.queryInput, '');
    assert.equal(input(el).value, '');
  });

  test('keeps cursor position when typing in the middle of the query', async() => {
    const el = fixtureSync(html`<test-search></test-search>`);
    el.query = 'ac';
    await el.updateComplete;
    const elInput = input(el);
    elInput.focus();
    elInput.value = 'abc';
    elInput.setSelectionRange(2, 2);
    elInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    assert.equal(elInput.value, 'abc');
    assert.equal(elInput.selectionStart, 2);
    assert.equal(elInput.selectionEnd, 2);
  });
});
