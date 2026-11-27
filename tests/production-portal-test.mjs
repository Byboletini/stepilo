process.env.STEPILO_TEST_PRODUCTION_BUNDLE='1';
await import('./smartrecruiters-flow.mjs');
console.log('PASS: the actual minified Vinext production actor executes in an isolated employer page without leaked build-time imports.');
