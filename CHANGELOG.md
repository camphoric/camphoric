# Changelog

## [0.23.0](https://github.com/camphoric/camphoric/compare/v0.22.0...v0.23.0) (2026-12-18)


### Features

* **client:** add a ShortAddress form field for a ZIP code and city only ([e1fad3f](https://github.com/camphoric/camphoric/commit/e1fad3fb6536ccf9610d77cb16fd15bf3eed8760)), refs [#1075](https://github.com/camphoric/camphoric/issues/1075)


### Bug Fixes

* **client:** fall back to a plain street input when Google can't be used ([2ffc3d0](https://github.com/camphoric/camphoric/commit/2ffc3d073953312b5f996f1f2229155124d1f857))
* **client:** keep only the latest address lookup, and show a failed one ([10fc4b6](https://github.com/camphoric/camphoric/commit/10fc4b6477fa4bcdad8ec688738cc7b43ef08bb3))
* **client:** keep ShortAddress towns when one lookup fails, and honour ui:hideError ([c91b8f6](https://github.com/camphoric/camphoric/commit/c91b8f6868f04e3bc66c7151bba00438eaf1f5c2))
* **client:** keep the street being typed when Google's autocomplete gives way ([be5621f](https://github.com/camphoric/camphoric/commit/be5621f36647ddf8db84e444ea0dd2dd58445812))
* **client:** stop the Places autocomplete mounting late or failing silently ([69e5ac2](https://github.com/camphoric/camphoric/commit/69e5ac2153e08d64b90ed7f9beebafdf8f6702b6))
* **client:** write Address autocomplete choices to the field's current path ([8b06e37](https://github.com/camphoric/camphoric/commit/8b06e372de53d486c61e0616084b1af235a14918))
* **deps:** bump django from 6.1.3 to 6.1.4 in /server ([72e2360](https://github.com/camphoric/camphoric/commit/72e2360767de335cc6300500396c357451383575))
* **email:** draw borders on Markdown tables in emails ([af43c36](https://github.com/camphoric/camphoric/commit/af43c361bd20c2255dac7ca3c8b74e650e617374)), refs [#1071](https://github.com/camphoric/camphoric/issues/1071)

## [0.22.0](https://github.com/camphoric/camphoric/compare/v0.21.0...v0.22.0) (2026-12-11)


### Features

* **settings:** manage an event's custom charge types in the admin ([71a6fc3](https://github.com/camphoric/camphoric/commit/71a6fc3f360567df49ef9b665db90081a6934af9)), closes [#1064](https://github.com/camphoric/camphoric/issues/1064)


### Bug Fixes

* **deps:** bump ajv-formats from 2.1.1 to 3.0.1 in /client ([d83d3c5](https://github.com/camphoric/camphoric/commit/d83d3c5f4c5a88251fbeb3acab400c4d4df7cca2))
* **deps:** bump gunicorn from 26.2.0 to 27.0.1 in /server ([21e6708](https://github.com/camphoric/camphoric/commit/21e67080a804b0eac2280177ef3392dd4b065849))
* **deps:** bump the minor-and-patch group in /client with 34 updates ([c01be4b](https://github.com/camphoric/camphoric/commit/c01be4b903a5887143c4f57c880bcbef3fd0ea77))
* **deps:** bump the minor-and-patch group in /data with 9 updates ([9901409](https://github.com/camphoric/camphoric/commit/9901409684a349c9eca853db05d376663ec27370))
* **deps:** bump the minor-and-patch group in /server with 5 updates ([e3e40d7](https://github.com/camphoric/camphoric/commit/e3e40d7374b533ecda5d172f23ce940539fe2177))
* **email:** send a camper email to every camper sharing an address ([54f1953](https://github.com/camphoric/camphoric/commit/54f19539109dfe8e959a9142b7f207157627a0b3)), closes [#1062](https://github.com/camphoric/camphoric/issues/1062)
* **lodging:** resize a stay only with the primary button ([51d33f7](https://github.com/camphoric/camphoric/commit/51d33f7c20f7069159e92e6b67e53ea0a9001257))
* **lodging:** stop a cancelled stay resize from saving on a later click ([932e404](https://github.com/camphoric/camphoric/commit/932e40473835b8f159149772354859456d989d07))

## [0.21.0](https://github.com/camphoric/camphoric/compare/v0.20.1...v0.21.0) (2026-11-27)


### Features

* **multi-event:** add organization report templates ([8e0d331](https://github.com/camphoric/camphoric/commit/8e0d331835f66b3d419efba73027412e0c505946)), closes [#1045](https://github.com/camphoric/camphoric/issues/1045) [#1041](https://github.com/camphoric/camphoric/issues/1041)
* **multi-event:** email past campers ([b03e102](https://github.com/camphoric/camphoric/commit/b03e102f7f990fb04e7f0ab1b578b21c7880e9b8)), closes [#1046](https://github.com/camphoric/camphoric/issues/1046) [#1041](https://github.com/camphoric/camphoric/issues/1041)
* **multi-event:** link campers across events and report attendance ([4ec8f8f](https://github.com/camphoric/camphoric/commit/4ec8f8f92a4f524a9d1eaf47375654db6550fc46)), closes [#1041](https://github.com/camphoric/camphoric/issues/1041)
* **payments:** make Cash a built-in payment type in place of Voucher ([0f6929e](https://github.com/camphoric/camphoric/commit/0f6929e7e0b0ef984330021c1e15e5a6d35026ad)), closes [#1037](https://github.com/camphoric/camphoric/issues/1037)


### Bug Fixes

* **email:** keep email accounts with their organization ([3fd28eb](https://github.com/camphoric/camphoric/commit/3fd28eb1c1b0d98e21d4aa4286725a7f2fcf717a))
* **email:** never send through another organization's account ([a0fdbf1](https://github.com/camphoric/camphoric/commit/a0fdbf163936045c91b07473f5cffd3a93a82bdb))
* **email:** send a test from the sender the dialog shows ([464c6b3](https://github.com/camphoric/camphoric/commit/464c6b38fbc228f690f35ff25041501963b33ae9))
* **email:** send group email from the sender the dialog shows ([239b6ed](https://github.com/camphoric/camphoric/commit/239b6edba89769e856fb4b2246b45cd49b06dd2a))
* **multi-event:** bound and steady organization report renders ([2a85f9b](https://github.com/camphoric/camphoric/commit/2a85f9b42f7a7fd608a1ea9bbee01f57798da316)), closes [#1045](https://github.com/camphoric/camphoric/issues/1045)
* **multi-event:** keep email rules and reviewed people steady ([aee77d2](https://github.com/camphoric/camphoric/commit/aee77d22dd9023880234798eed4bdb0573eb0a9c)), closes [#1046](https://github.com/camphoric/camphoric/issues/1046)
* **multi-event:** keep series saves and links consistent ([56dccb7](https://github.com/camphoric/camphoric/commit/56dccb7bf03ccc5799a887419e4bb1d0a33ee5c7)), closes [#1041](https://github.com/camphoric/camphoric/issues/1041)
* **payments:** version the rows the Cash migration changes ([857711d](https://github.com/camphoric/camphoric/commit/857711dd3568e23df6e7a1a794b3438fdff34f20)), closes [#1037](https://github.com/camphoric/camphoric/issues/1037)

## [0.20.1](https://github.com/camphoric/camphoric/compare/v0.20.0...v0.20.1) (2026-11-19)


### Bug Fixes

* **register:** keep the last change when going Back from the payment step ([11777ea](https://github.com/camphoric/camphoric/commit/11777eaa7f6a83c4a22913d144df3f13c47d3b05)), closes [#1038](https://github.com/camphoric/camphoric/issues/1038)

## [0.20.0](https://github.com/camphoric/camphoric/compare/v0.19.0...v0.20.0) (2026-11-18)


### Features

* **client:** build the phone widget on react-phone-number-input with Mantine controls ([0d14e43](https://github.com/camphoric/camphoric/commit/0d14e4374502fcf88174cd704467fe7cbdc45200)), closes [#748](https://github.com/camphoric/camphoric/issues/748)


### Bug Fixes

* **client:** check a phone in a oneOf option, and quote a saved number the field can't show ([a676a92](https://github.com/camphoric/camphoric/commit/a676a92c57e8ccbbb80f0340c2f0c78fbc6273db))
* **client:** refuse a phone number its country's numbers can't be ([dae330c](https://github.com/camphoric/camphoric/commit/dae330cb0c50aa2d4573b435eb9507c23e10b6bb))
* **client:** refuse a phone number that is cut short for its country ([0d14e43](https://github.com/camphoric/camphoric/commit/0d14e4374502fcf88174cd704467fe7cbdc45200)), closes [#1034](https://github.com/camphoric/camphoric/issues/1034)
* **docker:** run the dev stack's Django on the base settings, not the VM's override ([ee0818c](https://github.com/camphoric/camphoric/commit/ee0818c03926c2bd9baaa8af04c6f21eb5811811))

## [0.19.0](https://github.com/camphoric/camphoric/compare/v0.18.0...v0.19.0) (2026-11-18)


### Features

* **api:** add a dry run listing registrations a save would reprice ([17fdfb8](https://github.com/camphoric/camphoric/commit/17fdfb8d39a83258a8246091cf052e352ebaa3e0)), closes [#805](https://github.com/camphoric/camphoric/issues/805)
* **api:** download all of an event's data as JSON from the event's settings ([3c695d9](https://github.com/camphoric/camphoric/commit/3c695d91fc0ca5d4aaa5c0034a0e51c55d7df9b3)), closes [#1016](https://github.com/camphoric/camphoric/issues/1016)
* **api:** keep a cancellation fee when a camper is cancelled ([a528926](https://github.com/camphoric/camphoric/commit/a52892664c7fe5a3a5fe2f115a7f12989d1f67b2)), closes [#1023](https://github.com/camphoric/camphoric/issues/1023)
* **api:** let Registrars download an event's data, and leave users and contracts out of it ([1f6f5e2](https://github.com/camphoric/camphoric/commit/1f6f5e2b50a7ef07a34b3202dbc4ac5f8ff95236)), closes [#1016](https://github.com/camphoric/camphoric/issues/1016)
* **api:** stop recording event data downloads in the change history ([d86d0e7](https://github.com/camphoric/camphoric/commit/d86d0e7d8745a9bf86c762917ce73f3264a6f62c)), closes [#1016](https://github.com/camphoric/camphoric/issues/1016)
* **api:** work out an event's cancellation fee from JsonLogic ([19fab77](https://github.com/camphoric/camphoric/commit/19fab77cbe9fd6ae37ac273e4c81d11490afa610))
* **client:** collapse report categories and indent their reports ([2fa676b](https://github.com/camphoric/camphoric/commit/2fa676bb7c745dcc5836522b19d1b7b0ba709eaa)), closes [#1014](https://github.com/camphoric/camphoric/issues/1014)
* **data:** add a script that downloads an event's data as JSON ([c3f0289](https://github.com/camphoric/camphoric/commit/c3f02895e8621801719807833b1370ed67080580)), closes [#1016](https://github.com/camphoric/camphoric/issues/1016)
* **data:** add an event's cancellation fee to the import spec ([d5423a8](https://github.com/camphoric/camphoric/commit/d5423a82f05367c3bb52f247f1584d948132e559))
* **docker:** let the dev stack's host ports be moved, so stacks can run side by side ([9b2a85a](https://github.com/camphoric/camphoric/commit/9b2a85acc38f0cf44d5c51f47a6f25ac4a1dde3b))
* **payments:** add a Payments area listing what an event's money needs doing ([746ac43](https://github.com/camphoric/camphoric/commit/746ac43e5654d97b0f90b63698671a2b7b12f915)), closes [#1024](https://github.com/camphoric/camphoric/issues/1024)
* **payments:** add a Totals view to the Payments area ([a265d9b](https://github.com/camphoric/camphoric/commit/a265d9b82f7363ea6fe7c57720e2f1ed84fb4357)), closes [#1024](https://github.com/camphoric/camphoric/issues/1024)
* **payments:** stop PayPal refunds at PayPal's refund window, and say until when ([c854b88](https://github.com/camphoric/camphoric/commit/c854b8898d81aceb37270406a97311594606d88e))


### Bug Fixes

* **api:** accept every valid email address on registration, not just a hand-written subset ([54a49d7](https://github.com/camphoric/camphoric/commit/54a49d7f88fcf9034b737920ed2589dbaca1166d))
* **api:** address review findings on cancellation fees ([7af7fe5](https://github.com/camphoric/camphoric/commit/7af7fe5acc3df08ad5c1277d9fc079ae62a128d0))
* **api:** keep registration uuids and bare invitation codes out of the event data export ([0125608](https://github.com/camphoric/camphoric/commit/0125608285b91337be3043d07515678c081702a6)), closes [#1016](https://github.com/camphoric/camphoric/issues/1016)
* **api:** reprice a completed registration as of its completion ([39aedd2](https://github.com/camphoric/camphoric/commit/39aedd20674b5e21c8cd725337ca0a6294301fe2)), closes [#805](https://github.com/camphoric/camphoric/issues/805)
* **client:** check the email format by the same rule as the server ([54a49d7](https://github.com/camphoric/camphoric/commit/54a49d7f88fcf9034b737920ed2589dbaca1166d)), closes [#1013](https://github.com/camphoric/camphoric/issues/1013)
* **client:** forget a report category's collapse once it leaves the list ([1924a09](https://github.com/camphoric/camphoric/commit/1924a0968b8a51ac9944fa6f30435fc3be16deff))
* **client:** read the dev server's VITE_API_PROXY from client/.env too ([9b2a85a](https://github.com/camphoric/camphoric/commit/9b2a85acc38f0cf44d5c51f47a6f25ac4a1dde3b))
* **data:** keep event data exports out of git, and let --output name a directory ([017e8d7](https://github.com/camphoric/camphoric/commit/017e8d765e6e4647faa3b1d61fb3553d13a53fcc)), closes [#1016](https://github.com/camphoric/camphoric/issues/1016)
* **docker:** give gunicorn's control socket a directory the app user can write ([11ee99d](https://github.com/camphoric/camphoric/commit/11ee99d1463d91c0517c2eff2ff72d08a42f2361))
* **docs:** say a gunicornc worker change ends at the next reload too ([9f30fdb](https://github.com/camphoric/camphoric/commit/9f30fdb83341c9e9634b050cd2bd41f2e3e1f1c6))
* **payments:** let a late retry of a lost PayPal refund reach PayPal ([a6a6bbc](https://github.com/camphoric/camphoric/commit/a6a6bbcf67e89fe759dfebeec4b7a1818554b022))
* **payments:** pair a refund's invoice with its PayPal payment, and list past due only when owed ([2d89ebd](https://github.com/camphoric/camphoric/commit/2d89ebd90f9eafe935405093f7584c26a1cb4645))
* **payments:** show a cancelled invoice as asking nothing in the invoices ledger ([f6853bc](https://github.com/camphoric/camphoric/commit/f6853bc4547818ea3acbefc5abac146fcdc81f2e))

## [0.18.0](https://github.com/camphoric/camphoric/compare/v0.17.0...v0.18.0) (2026-11-12)


### ⚠ BREAKING CHANGES

* **api:** replace /api-token-auth/ with personal access tokens
* **data:** POST /api-token-auth/ answers 410 and `Authorization: Token` is refused with 401; scripts need a personal access token. CAMPHORIC_API_TOKEN_TTL and rest_framework.authtoken are removed, and migration 0096 drops the old token table. The admin's user menu item "Connected apps" for a user is now "Apps and tokens".

### Features

* **admin:** list events newest open date first in the event chooser ([95564b5](https://github.com/camphoric/camphoric/commit/95564b586053e5cde03a44bf819354ac8278f8ab)), closes [#993](https://github.com/camphoric/camphoric/issues/993)
* **api:** let an event define its own payment types, importable with the event ([6b8bfe6](https://github.com/camphoric/camphoric/commit/6b8bfe6bfafbe331f851400ac4dcb81f569fc6fc)), closes [#1002](https://github.com/camphoric/camphoric/issues/1002)
* **api:** replace /api-token-auth/ with personal access tokens ([96196f6](https://github.com/camphoric/camphoric/commit/96196f6e42a78e3a9eb0641fe8b9b0552316c416))
* **client:** give number fields a widget that keeps to the schema's limits ([cf4a3b8](https://github.com/camphoric/camphoric/commit/cf4a3b84fa529d478ec892964b88d4a261962f46)), closes [#987](https://github.com/camphoric/camphoric/issues/987) [#988](https://github.com/camphoric/camphoric/issues/988)
* **client:** manage personal access tokens from the account menu ([96196f6](https://github.com/camphoric/camphoric/commit/96196f6e42a78e3a9eb0641fe8b9b0552316c416))
* **client:** offer and label an event's own payment types when recording payments and refunds ([6b8bfe6](https://github.com/camphoric/camphoric/commit/6b8bfe6bfafbe331f851400ac4dcb81f569fc6fc))
* **client:** put the event name and report category at the front of a downloaded report's file name ([4a18e5e](https://github.com/camphoric/camphoric/commit/4a18e5e91d10fd601081557f01e753168af52771)), closes [#1001](https://github.com/camphoric/camphoric/issues/1001)
* **data:** import an event's payment types, with examples in Sample Camp ([6b8bfe6](https://github.com/camphoric/camphoric/commit/6b8bfe6bfafbe331f851400ac4dcb81f569fc6fc))
* **data:** import with a minted token in CI, Ansible and Docker ([96196f6](https://github.com/camphoric/camphoric/commit/96196f6e42a78e3a9eb0641fe8b9b0552316c416))
* **data:** match an imported report to the event's by title and update it ([8a17425](https://github.com/camphoric/camphoric/commit/8a174252f97ef57835db994268d3efeb7cef7aeb))
* **reports:** sort reports by title and group them by category ([8a17425](https://github.com/camphoric/camphoric/commit/8a174252f97ef57835db994268d3efeb7cef7aeb)), closes [#992](https://github.com/camphoric/camphoric/issues/992)
* **templating:** warn when a template reads a pricing or form field the event doesn't define ([cf4a3b8](https://github.com/camphoric/camphoric/commit/cf4a3b84fa529d478ec892964b88d4a261962f46)), closes [#994](https://github.com/camphoric/camphoric/issues/994)


### Bug Fixes

* **ansible:** give up a VM start-up migration that waits on a lock ([5c55122](https://github.com/camphoric/camphoric/commit/5c55122fec7b05a59d74215b7964bfe9e44732b8))
* **ansible:** let the VM's server start when its migrations hang ([293c87d](https://github.com/camphoric/camphoric/commit/293c87da60e053a86e6971d4500c4f94cc619514))
* **api:** keep malformed event payment types and moved payments in line ([5cbf37c](https://github.com/camphoric/camphoric/commit/5cbf37cc74bebfe82147535c41698f346a86ab35))
* **api:** let a superuser delete a user with connected apps in the Django admin ([d2abeaf](https://github.com/camphoric/camphoric/commit/d2abeafb0daaddb4f068dec8836afde770bb671c))
* **client:** count a phone field holding only its dial code as empty ([cf4a3b8](https://github.com/camphoric/camphoric/commit/cf4a3b84fa529d478ec892964b88d4a261962f46)), closes [#986](https://github.com/camphoric/camphoric/issues/986)
* **client:** link each custom form widget's description for screen readers ([1ce5009](https://github.com/camphoric/camphoric/commit/1ce500937d94f19c7c3a9b594b072341d3100181))
* **client:** offer a number field's examples and treat a pasted dial code as empty ([5efaa47](https://github.com/camphoric/camphoric/commit/5efaa474d5715e3e0fd76c99e17e9d0de79ae207))
* **client:** replace C1 control characters in a downloaded report's file name too ([41c69dd](https://github.com/camphoric/camphoric/commit/41c69dd649c3a01534b1325ae9fc11c45fbe6552)), closes [#1001](https://github.com/camphoric/camphoric/issues/1001)
* **client:** show payment types even from a malformed or repeating list ([5cbf37c](https://github.com/camphoric/camphoric/commit/5cbf37cc74bebfe82147535c41698f346a86ab35))
* **dev:** have vagrant-doctor say the server is still starting, not that the VM is healthy ([5c55122](https://github.com/camphoric/camphoric/commit/5c55122fec7b05a59d74215b7964bfe9e44732b8))
* **docs:** roll back a branch's migrations from that branch ([5c55122](https://github.com/camphoric/camphoric/commit/5c55122fec7b05a59d74215b7964bfe9e44732b8))
* **docs:** say what migrating back from another branch actually unapplies ([8d3ce01](https://github.com/camphoric/camphoric/commit/8d3ce01c6df4d75695ff5a3278e35416e847ef2b))
* **reports:** let a category shared by several reports be respelt ([2052d1c](https://github.com/camphoric/camphoric/commit/2052d1c164e6fd8e4bd6d53b7899fa27c13b438c))
* **templating:** keep every branch's questions for an object several branches define ([5efaa47](https://github.com/camphoric/camphoric/commit/5efaa474d5715e3e0fd76c99e17e9d0de79ae207))
* **templating:** make every CSV report cell formula-safe, filter or not ([72173d0](https://github.com/camphoric/camphoric/commit/72173d01506b478fefed75ad1e3486d4b959863e)), closes [#1004](https://github.com/camphoric/camphoric/issues/1004)
* **templating:** stop CSV report cells from running as spreadsheet formulas ([530a4b1](https://github.com/camphoric/camphoric/commit/530a4b13f5cb533373a723a2d745fffad8641a71)), closes [#1004](https://github.com/camphoric/camphoric/issues/1004)

## [0.17.0](https://github.com/camphoric/camphoric/compare/v0.16.0...v0.17.0) (2026-11-06)


### Features

* **data:** add and remove list items and campers in the e2e page object (list, removeCamper) ([57da044](https://github.com/camphoric/camphoric/commit/57da044c1eee79d92a6811572b9b8f012c2b79ef))
* **data:** create invitations in the e2e harness (admin.invite) ([57da044](https://github.com/camphoric/camphoric/commit/57da044c1eee79d92a6811572b9b8f012c2b79ef))
* **data:** raise the e2e server's registration throttles ([57da044](https://github.com/camphoric/camphoric/commit/57da044c1eee79d92a6811572b9b8f012c2b79ef))
* **data:** read the email the e2e server sent (admin.emails) ([57da044](https://github.com/camphoric/camphoric/commit/57da044c1eee79d92a6811572b9b8f012c2b79ef))
* **data:** read the payment step's totals in the e2e page object (paymentTotal) ([57da044](https://github.com/camphoric/camphoric/commit/57da044c1eee79d92a6811572b9b8f012c2b79ef))
* **data:** take online payments in e2e tests through a fake PayPal (onlinePayment, startOnlinePayment, payPal.order) ([57da044](https://github.com/camphoric/camphoric/commit/57da044c1eee79d92a6811572b9b8f012c2b79ef))

## [0.16.0](https://github.com/camphoric/camphoric/compare/v0.15.0...v0.16.0) (2026-11-06)


### ⚠ BREAKING CHANGES

* **api:** make each version of an organization's terms one Markdown document
* **client:** contract versions have `body` in place of `sections` (GET/POST/PATCH /api/contracts/, /api/organizations/{id}/contract, /api/user/agreements); the public privacy-policy endpoint answers the whole text without `title`, and the register config's `privacyPolicy` is `{ organization }`.

### Features

* **api:** answer the unsubscribe link with a redirect, and the page with JSON ([876ab47](https://github.com/camphoric/camphoric/commit/876ab473b65c4a0e8d256c51b899786e32573a6c)), closes [#982](https://github.com/camphoric/camphoric/issues/982)
* **api:** ask for every organization's terms at sign-in, OAuth included ([23945ec](https://github.com/camphoric/camphoric/commit/23945ecbc0c2100d7f3a0f69dcde4034ee35271e))
* **api:** describe and decide an app's authorization request at /api/oauth/authorize ([e140620](https://github.com/camphoric/camphoric/commit/e1406207622e7c7ece38074d7878dfa8808479ce)), closes [#980](https://github.com/camphoric/camphoric/issues/980)
* **api:** let third-party apps call the API for users with OAuth 2.0 ([52e12bf](https://github.com/camphoric/camphoric/commit/52e12bf13e7ae528bb01e6f30ede04319a515f26))
* **api:** make each version of an organization's terms one Markdown document ([02d6e7a](https://github.com/camphoric/camphoric/commit/02d6e7afde4c11904d5593e42b893aa448ac8911))
* **api:** require agreeing to each organization's terms ([b55d3a1](https://github.com/camphoric/camphoric/commit/b55d3a1ea13f28e6e59d756227aa2918b0e3c8f6)), closes [#946](https://github.com/camphoric/camphoric/issues/946)
* **client:** ask for every pending organization's terms in turn after sign-in ([23945ec](https://github.com/camphoric/camphoric/commit/23945ecbc0c2100d7f3a0f69dcde4034ee35271e)), closes [#980](https://github.com/camphoric/camphoric/issues/980)
* **client:** connected apps for everyone, and an Apps screen for Admins ([52e12bf](https://github.com/camphoric/camphoric/commit/52e12bf13e7ae528bb01e6f30ede04319a515f26)), closes [#964](https://github.com/camphoric/camphoric/issues/964)
* **client:** edit an organization's terms as one Markdown document, with a preview ([02d6e7a](https://github.com/camphoric/camphoric/commit/02d6e7afde4c11904d5593e42b893aa448ac8911)), closes [#980](https://github.com/camphoric/camphoric/issues/980)
* **client:** gate each organization behind its terms ([b55d3a1](https://github.com/camphoric/camphoric/commit/b55d3a1ea13f28e6e59d756227aa2918b0e3c8f6))
* **client:** make the group-email unsubscribe page a page of the client ([876ab47](https://github.com/camphoric/camphoric/commit/876ab473b65c4a0e8d256c51b899786e32573a6c))
* **client:** make the OAuth authorization page a page of the client ([e140620](https://github.com/camphoric/camphoric/commit/e1406207622e7c7ece38074d7878dfa8808479ce))
* **data:** import group emails, promo codes and the invoice email ([03e7ab5](https://github.com/camphoric/camphoric/commit/03e7ab51b9ca9d7283f80facddd38ee623c96645)), closes [#970](https://github.com/camphoric/camphoric/issues/970)


### Bug Fixes

* **api:** answer every terms decision, and keep publishing for people ([3b9db31](https://github.com/camphoric/camphoric/commit/3b9db311980497f35113d774b59ff10369779a03))
* **api:** ask search engines not to index the unsubscribe link or page ([c11427f](https://github.com/camphoric/camphoric/commit/c11427fce81f1799723dda64e5e3feb68032d67d)), closes [#982](https://github.com/camphoric/camphoric/issues/982)
* **api:** end app access in every process, and throttle only bad tokens ([e459b74](https://github.com/camphoric/camphoric/commit/e459b7453a4c5e9d1289e3acba45738eab9c5b5d)), closes [#964](https://github.com/camphoric/camphoric/issues/964)
* **api:** publish only the contract draft the admin read ([90a0df1](https://github.com/camphoric/camphoric/commit/90a0df1ea1ecd2a72b87e1b08f78b79749eabfce))
* **api:** render the OAuth terms with the admin's own Markdown pipeline ([36394b2](https://github.com/camphoric/camphoric/commit/36394b2a3b4920a8360d706cdbd0ce077ae4b056))
* **api:** wrap long addresses on the OAuth terms page on a phone ([c4c3922](https://github.com/camphoric/camphoric/commit/c4c3922d19947d4693c027670aebb6cea369d553))
* **client:** keep the Disconnect button whole beside long app details ([19ae662](https://github.com/camphoric/camphoric/commit/19ae6623e28b821b0b1a0f6065ed65b4e078f57a))
* **client:** keep the unsubscribe page's answer through a later read ([c11427f](https://github.com/camphoric/camphoric/commit/c11427fce81f1799723dda64e5e3feb68032d67d))
* **client:** keep Users and Apps behind the terms, and the admin out after a lost sign-in ([3b9db31](https://github.com/camphoric/camphoric/commit/3b9db311980497f35113d774b59ff10369779a03))
* **client:** say why a change was refused for unagreed terms ([90a0df1](https://github.com/camphoric/camphoric/commit/90a0df1ea1ecd2a72b87e1b08f78b79749eabfce))

## [0.15.0](https://github.com/camphoric/camphoric/compare/v0.14.0...v0.15.0) (2026-11-05)


### ⚠ BREAKING CHANGES

* **data:** @camphoric/camphoric-event-import-tools requires Node ^22.13.0 || >=23.5.0; Node 20 and Node 22 before 22.13.0 are no longer supported.
* **deps:** the server needs Python 3.15. Hosts deployed by the Ansible role get it from the deadsnakes PPA on their next deploy; hosts set up by hand must install Python 3.15 and a current pipenv first.
* **api:** registrations no longer have `completed`, and lists answer 400 to the `completed` and `registration__completed` filters. Admin pages open across the deploy must be reloaded.
* **client:** releases no longer carry frontend-build.tar.gz (the v1 build); use frontend-build-v2.tar.gz. Ansible deploys now serve the v2 client, and the js-build-main branch stops updating.
* **server:** the image's CMD and the ansible service run camphoric_server.asgi:application with uvicorn_worker.UvicornWorker. A deployment that overrides the command, or passes --worker-class through GUNICORN_CMD_ARGS, must keep that worker class. gunicorn's --timeout no longer stops a slow request.

### Features

* **ansible:** add a playbook that only runs database migrations ([689aec8](https://github.com/camphoric/camphoric/commit/689aec8a7f8cbb01b8818fc244e7a5d0f81812cd))
* **api:** add CAMPHORIC_INCOMPLETE_RETENTION_DAYS for the nightly clean-up ([1691df2](https://github.com/camphoric/camphoric/commit/1691df2b1f70700d0dd7316eaf5bfd2a133a50c9))
* **api:** add CAMPHORIC_REGISTRATION_DRAFT_RATE for saving drafts ([f804cb8](https://github.com/camphoric/camphoric/commit/f804cb85cff2992d317c64d11d90c356751ff938))
* **api:** filter every event's lists by event and refuse unknown filters ([036fd64](https://github.com/camphoric/camphoric/commit/036fd6404a2862211ffacdc24730d62b612a5b9f)), closes [#935](https://github.com/camphoric/camphoric/issues/935)
* **api:** keep unfinished registrations as drafts until they're completed ([f804cb8](https://github.com/camphoric/camphoric/commit/f804cb85cff2992d317c64d11d90c356751ff938)), closes [#941](https://github.com/camphoric/camphoric/issues/941)
* **api:** leave registration drafts out of database backups ([1691df2](https://github.com/camphoric/camphoric/commit/1691df2b1f70700d0dd7316eaf5bfd2a133a50c9))
* **api:** refuse a list filter given no value ([9c0d22c](https://github.com/camphoric/camphoric/commit/9c0d22c3abacce43c92a6f2b3f8be815433b9b10)), closes [#935](https://github.com/camphoric/camphoric/issues/935)
* **api:** remove Registration.completed ([4046aca](https://github.com/camphoric/camphoric/commit/4046acac8f0e5283d341252ab5fa0c1d2636895c))
* **audit:** start a registration's audit log at completion ([1691df2](https://github.com/camphoric/camphoric/commit/1691df2b1f70700d0dd7316eaf5bfd2a133a50c9))
* **client:** retire the v1 client and serve client_v2 everywhere ([6016ff2](https://github.com/camphoric/camphoric/commit/6016ff2cc995bcf7b9a0d6b0324dc9877a43195e))
* **concurrency:** refuse admin saves made from a stale record ([69db71a](https://github.com/camphoric/camphoric/commit/69db71a90ca54cdee21d06da805c56e55c892ce3)), closes [#770](https://github.com/camphoric/camphoric/issues/770)
* **data:** add e2e scaffolding for testing an event's registration form ([e98f014](https://github.com/camphoric/camphoric/commit/e98f01486f51fa83773c2840bd32734ed3e61e67))
* **data:** add Sample Camp, an anonymous event that exercises the import contract ([f88285e](https://github.com/camphoric/camphoric/commit/f88285e77c44cb70ed4b5ff2e7f98f76a953a935))
* **data:** add scripts that generate bulk registrations for each camp ([3491112](https://github.com/camphoric/camphoric/commit/3491112cbb3213731a681301dc39632cce9a7dbf))
* **data:** import every event when a dev environment starts ([122d61e](https://github.com/camphoric/camphoric/commit/122d61e9f170d67c5ff9ca9b4db0504183d70c07))
* **data:** let each event declare the organization it belongs to ([70853bd](https://github.com/camphoric/camphoric/commit/70853bd5223b0134fd7e259a241c2dc05d22b6c1))
* **data:** move the event creator and organization loader into import-tools ([c6e8468](https://github.com/camphoric/camphoric/commit/c6e8468a6b2326885a74e24eb036e3c57aa67c1e))
* **data:** publish the event import spec and tools to GitHub Packages ([d26b182](https://github.com/camphoric/camphoric/commit/d26b182d5fe44cc31dbd1747572a267439053574))
* **leases:** show who is editing a record, and let others take over ([9272505](https://github.com/camphoric/camphoric/commit/927250517ab38b65a660f2554e2376d382ade9f2)), closes [#770](https://github.com/camphoric/camphoric/issues/770)
* **live:** mark records being edited in every admin list ([5603f9c](https://github.com/camphoric/camphoric/commit/5603f9cd67dc4e748c775913c6fe256f71b78832))
* **live:** show what other admins change as they change it ([7a374ad](https://github.com/camphoric/camphoric/commit/7a374ad409dac402309c7396503c35c7aa95369d)), closes [#770](https://github.com/camphoric/camphoric/issues/770)
* **promo-codes:** let a promo code leave out registration types ([e71a5fd](https://github.com/camphoric/camphoric/commit/e71a5fd5a7f70da7072db78f7530db21918795f5)), closes [#783](https://github.com/camphoric/camphoric/issues/783)
* **promo-codes:** only Admins delete promo codes ([8137709](https://github.com/camphoric/camphoric/commit/8137709424fc491dae8ee245bcf11d601025c0e9)), closes [#783](https://github.com/camphoric/camphoric/issues/783)
* **registration:** save the form as it's filled in, and say so ([f804cb8](https://github.com/camphoric/camphoric/commit/f804cb85cff2992d317c64d11d90c356751ff938))
* **reports:** print a report's output by itself ([d2ac7f4](https://github.com/camphoric/camphoric/commit/d2ac7f42e83d46308b7f5541c6f6a4ec278b6c73)), closes [#728](https://github.com/camphoric/camphoric/issues/728)
* **server:** run on ASGI with uvicorn workers and psycopg 3 ([e3bea45](https://github.com/camphoric/camphoric/commit/e3bea451a4939cb73634ee6cdede01311ea217be)), closes [#770](https://github.com/camphoric/camphoric/issues/770)


### Bug Fixes

* **admin:** show an invitation as redeemed only once a registration completes ([a90038b](https://github.com/camphoric/camphoric/commit/a90038bfe99da8995c4b9ba25fa3710b4fb8742d))
* **ansible:** drop the role tags that never selected their tasks ([1cab471](https://github.com/camphoric/camphoric/commit/1cab4717be4f625e4d53f64c325f1eda7dc519f8))
* **api:** build account links only from CAMPHORIC_PUBLIC_URL ([cb1060e](https://github.com/camphoric/camphoric/commit/cb1060e2f71262dfbbd477b2d631348dbc5dd59c))
* **api:** cap API token keys at one lifetime and bound templated text sizes ([d6ae45a](https://github.com/camphoric/camphoric/commit/d6ae45afc4a8ab542e358270b62796deada3a10d)), closes [#818](https://github.com/camphoric/camphoric/issues/818)
* **api:** cap the drafts nobody has sent an event may hold ([e7d785d](https://github.com/camphoric/camphoric/commit/e7d785d722ce7692281a110014ff047d7b0be7c8)), closes [#957](https://github.com/camphoric/camphoric/issues/957)
* **api:** close the gaps in single invitation redemption ([988a0a0](https://github.com/camphoric/camphoric/commit/988a0a0e523612fee53b204469065d3383a3d0ba)), closes [#803](https://github.com/camphoric/camphoric/issues/803)
* **api:** complete a draft only at what its page was asking ([26d2974](https://github.com/camphoric/camphoric/commit/26d2974d971dcad4ac7a19a118f32d6b3adc6e06))
* **api:** count a registration added through the API as completed ([4046aca](https://github.com/camphoric/camphoric/commit/4046acac8f0e5283d341252ab5fa0c1d2636895c))
* **api:** credit no one for a delete the audit log didn't record ([1691df2](https://github.com/camphoric/camphoric/commit/1691df2b1f70700d0dd7316eaf5bfd2a133a50c9))
* **api:** default to secure cookies and send HSTS ([cb1060e](https://github.com/camphoric/camphoric/commit/cb1060e2f71262dfbbd477b2d631348dbc5dd59c))
* **api:** delete a user's API token when their password changes ([cb1060e](https://github.com/camphoric/camphoric/commit/cb1060e2f71262dfbbd477b2d631348dbc5dd59c))
* **api:** draw invitation codes with secrets and throttle their lookup ([cb1060e](https://github.com/camphoric/camphoric/commit/cb1060e2f71262dfbbd477b2d631348dbc5dd59c))
* **api:** end the live stream for a user who must change their password ([cb1060e](https://github.com/camphoric/camphoric/commit/cb1060e2f71262dfbbd477b2d631348dbc5dd59c))
* **api:** expire API tokens a day after the sign-in that issued them ([a018adb](https://github.com/camphoric/camphoric/commit/a018adb6c9ba8737097ca5a227319c5f89708a90))
* **api:** expire API tokens and keep templated CSS from covering the page ([a018adb](https://github.com/camphoric/camphoric/commit/a018adb6c9ba8737097ca5a227319c5f89708a90)), closes [#818](https://github.com/camphoric/camphoric/issues/818)
* **api:** harden tokens, admin links, invitations, cookies and lookups ([cb1060e](https://github.com/camphoric/camphoric/commit/cb1060e2f71262dfbbd477b2d631348dbc5dd59c)), closes [#818](https://github.com/camphoric/camphoric/issues/818)
* **api:** ignore a non-ASCII digit organization on the public event list ([74d6070](https://github.com/camphoric/camphoric/commit/74d6070f54a94433966293da2943d3de7078689c)), closes [#935](https://github.com/camphoric/camphoric/issues/935)
* **api:** ignore lodging_shared_with for a camper who isn't sharing ([26d2974](https://github.com/camphoric/camphoric/commit/26d2974d971dcad4ac7a19a118f32d6b3adc6e06))
* **api:** keep a draft's uuid out of the admin API and templates ([73db1ab](https://github.com/camphoric/camphoric/commit/73db1abf758776e2bd62a41e5a375c920c0ea0ec))
* **api:** keep a paid invoice from being rewritten by a PayPal order ([73db1ab](https://github.com/camphoric/camphoric/commit/73db1abf758776e2bd62a41e5a375c920c0ea0ec))
* **api:** keep idle connections open longer than Node's fetch reuses them ([7ab6e29](https://github.com/camphoric/camphoric/commit/7ab6e29ca33511684acec3a5be0d16ec522003c9))
* **api:** keep payment edits from contradicting their refunds or PayPal capture ([ffbcab9](https://github.com/camphoric/camphoric/commit/ffbcab93f02f1f3a430ce84cf14d6d9ed12a07c3))
* **api:** keep the audit history of incomplete registrations with money ([4046aca](https://github.com/camphoric/camphoric/commit/4046acac8f0e5283d341252ab5fa0c1d2636895c))
* **api:** leave a sent draft as it was when a late save arrives ([264cc59](https://github.com/camphoric/camphoric/commit/264cc59ffb3e65d19d8c02a81a1f9e3df78d5b32)), closes [#952](https://github.com/camphoric/camphoric/issues/952)
* **api:** leave out an unticked lodging_shared_with on every read ([73db1ab](https://github.com/camphoric/camphoric/commit/73db1abf758776e2bd62a41e5a375c920c0ea0ec))
* **api:** leave payment options' titles out of the quote ([7d6df43](https://github.com/camphoric/camphoric/commit/7d6df4374f56f918fe1193eb38ec75aad08ed808)), closes [#958](https://github.com/camphoric/camphoric/issues/958)
* **api:** let only the first completed registration redeem an invitation ([a90038b](https://github.com/camphoric/camphoric/commit/a90038bfe99da8995c4b9ba25fa3710b4fb8742d)), closes [#803](https://github.com/camphoric/camphoric/issues/803)
* **api:** limit lodging_shared_with on the form, not at payment ([5545d41](https://github.com/camphoric/camphoric/commit/5545d4137d147ddfe5ff1200f9255ab7f09212b0))
* **api:** only superusers act on superusers' accounts ([2b2750b](https://github.com/camphoric/camphoric/commit/2b2750ba0c03ef77a05363875ea3a9f78496dd94)), closes [#794](https://github.com/camphoric/camphoric/issues/794) [#819](https://github.com/camphoric/camphoric/issues/819)
* **api:** protect staff accounts too, and void links when Django access changes ([8155268](https://github.com/camphoric/camphoric/commit/815526823324d26163edb0ab627f60ab12182d99)), closes [#794](https://github.com/camphoric/camphoric/issues/794)
* **api:** read history entries for fields since removed ([1691df2](https://github.com/camphoric/camphoric/commit/1691df2b1f70700d0dd7316eaf5bfd2a133a50c9))
* **api:** refuse a form priced at more than an invoice holds ([7d6df43](https://github.com/camphoric/camphoric/commit/7d6df4374f56f918fe1193eb38ec75aad08ed808)), closes [#956](https://github.com/camphoric/camphoric/issues/956)
* **api:** refuse a number too large for JSON and a NUL in a lookup ([73db1ab](https://github.com/camphoric/camphoric/commit/73db1abf758776e2bd62a41e5a375c920c0ea0ec))
* **api:** refuse a page's old quote once its registration is completed ([73db1ab](https://github.com/camphoric/camphoric/commit/73db1abf758776e2bd62a41e5a375c920c0ea0ec))
* **api:** refuse a payment at a price the page didn't show ([5545d41](https://github.com/camphoric/camphoric/commit/5545d4137d147ddfe5ff1200f9255ab7f09212b0))
* **api:** refuse draft saves the database can't store and POSTs to a draft's address ([5545d41](https://github.com/camphoric/camphoric/commit/5545d4137d147ddfe5ff1200f9255ab7f09212b0))
* **api:** refuse what can't be stored when the form is sent ([26d2974](https://github.com/camphoric/camphoric/commit/26d2974d971dcad4ac7a19a118f32d6b3adc6e06))
* **api:** release the lodging lock before asking PayPal for an order ([f804cb8](https://github.com/camphoric/camphoric/commit/f804cb85cff2992d317c64d11d90c356751ff938))
* **api:** reopen only the submission whose lodging filled up ([be97729](https://github.com/camphoric/camphoric/commit/be9772988a5aa7e2e26f9be4d488dc90e3789367))
* **api:** replace an API token near its end instead of renewing its key ([d6ae45a](https://github.com/camphoric/camphoric/commit/d6ae45afc4a8ab542e358270b62796deada3a10d))
* **api:** report no email problem for a confirmation dealt with otherwise ([7d6df43](https://github.com/camphoric/camphoric/commit/7d6df4374f56f918fe1193eb38ec75aad08ed808)), closes [#955](https://github.com/camphoric/camphoric/issues/955)
* **api:** require the SMTP password again when an email account's server changes ([6f0a109](https://github.com/camphoric/camphoric/commit/6f0a1094fab7cb74746c0c815c3d67fe9eff04eb)), closes [#802](https://github.com/camphoric/camphoric/issues/802)
* **api:** rewrite an unpaid invoice when the price falls to nothing ([73db1ab](https://github.com/camphoric/camphoric/commit/73db1abf758776e2bd62a41e5a375c920c0ea0ec))
* **api:** throttle anonymous registration steps per client address ([4adedb2](https://github.com/camphoric/camphoric/commit/4adedb204335772f4b5759b3232abdc391758298)), closes [#801](https://github.com/camphoric/camphoric/issues/801)
* **api:** throttle every sign-in path per address and per username ([5310085](https://github.com/camphoric/camphoric/commit/5310085c6ae9f45516127cf476472f0587444e81)), closes [#800](https://github.com/camphoric/camphoric/issues/800)
* **api:** warn of a confirmation that couldn't be sent with nowhere to report it ([be97729](https://github.com/camphoric/camphoric/commit/be9772988a5aa7e2e26f9be4d488dc90e3789367))
* **ci:** key the Playwright browser cache on the runner's OS release ([c1ceaeb](https://github.com/camphoric/camphoric/commit/c1ceaeb5f6a8d766cd73e67eda29ab61710616fc)), closes [#910](https://github.com/camphoric/camphoric/issues/910)
* **ci:** never upload a v1 build as the v2 release asset ([b82aeba](https://github.com/camphoric/camphoric/commit/b82aebafe6af1bb4a1af6a742a075b2721fcc4bc))
* **client_v2:** name scrolling table boxes as groups and keep their focus ([9f199dd](https://github.com/camphoric/camphoric/commit/9f199dd111f1642ca016770ae8ec1a3945c60606))
* **client_v2:** scroll wide tables in event text instead of widening the page ([e585389](https://github.com/camphoric/camphoric/commit/e58538979fe69e585e1e9c7afd17db58cbe7e924))
* **client_v2:** show a template's render error as text, never as HTML ([e585389](https://github.com/camphoric/camphoric/commit/e58538979fe69e585e1e9c7afd17db58cbe7e924))
* **client:** bound templated font sizes and text-decoration thickness ([d6ae45a](https://github.com/camphoric/camphoric/commit/d6ae45afc4a8ab542e358270b62796deada3a10d))
* **client:** clear the query cache on sign-out and when another user signs in ([b68abcb](https://github.com/camphoric/camphoric/commit/b68abcbb883a90198046d288105348eeaf06c08f)), closes [#809](https://github.com/camphoric/camphoric/issues/809)
* **client:** drop the deprecated baseUrl from the TypeScript config ([5bcbcd1](https://github.com/camphoric/camphoric/commit/5bcbcd1436e0d0b26e688ea579593e72cad66766))
* **client:** keep Mantine 8's font weights on Mantine 9 ([78e67d4](https://github.com/camphoric/camphoric/commit/78e67d42980c7b919d2ad902330e24ed045acb7b))
* **client:** keep only templated CSS and classes that can't draw over the page ([a018adb](https://github.com/camphoric/camphoric/commit/a018adb6c9ba8737097ca5a227319c5f89708a90))
* **client:** keep the space in the admin header's accessible name ([bd5b37b](https://github.com/camphoric/camphoric/commit/bd5b37b63cd893660c4f052ee5d58b32e18cfac9))
* **client:** keep unsaved admin edits when signing in again ([368e06b](https://github.com/camphoric/camphoric/commit/368e06bf923541b481c25455048d7f0c2e1bb72a))
* **client:** price live exactly as the server does ([8a58d71](https://github.com/camphoric/camphoric/commit/8a58d71484aed7e7df075fea54fe0c86b0e747f3)), closes [#810](https://github.com/camphoric/camphoric/issues/810)
* **client:** reset the cache whenever whoami becomes another user ([b3304b8](https://github.com/camphoric/camphoric/commit/b3304b8a5373c4ef721494521be0f7c1794e2e28)), closes [#809](https://github.com/camphoric/camphoric/issues/809)
* **client:** send the admin to sign in again when a request gets a 401 ([f7efa16](https://github.com/camphoric/camphoric/commit/f7efa16790ba06ece0593a70fc9c1505b0a61576))
* **client:** stay quiet on a 401 once the session check found the admin signed out ([fb9427e](https://github.com/camphoric/camphoric/commit/fb9427edbfb9f1d7c64aa749d2c04940d991fc26))
* **concurrency:** lock a family's rows in one order, and stop a false conflict ([ddd4b4c](https://github.com/camphoric/camphoric/commit/ddd4b4cfd909aadf7d1316a66be2f35cf8d6d099)), closes [#770](https://github.com/camphoric/camphoric/issues/770)
* **data:** check the organization an event declares before importing it ([3e3e29b](https://github.com/camphoric/camphoric/commit/3e3e29b99c737f88f069d196d639c09a3b97e913))
* **data:** copy reports before deleting in replace-live-reports ([b53d745](https://github.com/camphoric/camphoric/commit/b53d745106c7e5e0f029db60f2beb72089cbe642))
* **data:** declare the Node versions the import tools run on ([e506ed3](https://github.com/camphoric/camphoric/commit/e506ed33910181d38b0a46b49e935e841d54e9b8))
* **data:** give Lark's two-bed Camp 2 cabins capacity 2 and stop creating cabins 32 and 33 ([ee1fd61](https://github.com/camphoric/camphoric/commit/ee1fd61688e00eb8aba4b0413a0867908fab4684))
* **data:** keep reset-data-and-test from importing alongside docker compose up ([7543433](https://github.com/camphoric/camphoric/commit/754343397c8cfdb94f473b0ebd98b7262db61534))
* **data:** keep the event-import packages' versions independent ([fd96655](https://github.com/camphoric/camphoric/commit/fd96655bf7b707b7771c964a79781879e2a0c4af))
* **data:** keep the legacy report comparison and harden Sample Camp's reports ([85fa7b8](https://github.com/camphoric/camphoric/commit/85fa7b888aa5a6c600fd2b17d9d81ae91efa660e))
* **data:** keep the workspace spec when the weekly check updates events ([1e51231](https://github.com/camphoric/camphoric/commit/1e51231f43ba73e19e977c12ac77b274968403e8))
* **data:** only import into a local server unless CAMPHORIC_ALLOW_REMOTE=1 ([0d86923](https://github.com/camphoric/camphoric/commit/0d86923ca65837433d8bd1c85e61f7e74220e4c6)), closes [#815](https://github.com/camphoric/camphoric/issues/815)
* **data:** open an e2e event's registration before its sample registrations ([7543433](https://github.com/camphoric/camphoric/commit/754343397c8cfdb94f473b0ebd98b7262db61534))
* **data:** report an event module's validation errors when it has no event ([c6e8468](https://github.com/camphoric/camphoric/commit/c6e8468a6b2326885a74e24eb036e3c57aa67c1e))
* **data:** retry only GET, PUT and DELETE after a reset connection ([0d86923](https://github.com/camphoric/camphoric/commit/0d86923ca65837433d8bd1c85e61f7e74220e4c6))
* **data:** stop a failed import request from ending the process ([7543433](https://github.com/camphoric/camphoric/commit/754343397c8cfdb94f473b0ebd98b7262db61534))
* **data:** stop the importer crashing on an empty (204) response when re-importing lodging ([ee1fd61](https://github.com/camphoric/camphoric/commit/ee1fd61688e00eb8aba4b0413a0867908fab4684))
* **data:** treat a report already gone as deleted in replace-live-reports ([5bd3042](https://github.com/camphoric/camphoric/commit/5bd304292ed7603624c0a7634e4e6668d5fb7d4c))
* **deps:** bump certifi from 2026.7.22 to 2026.10.19 in /server ([6e65e25](https://github.com/camphoric/camphoric/commit/6e65e253c1d7f9601ce8be32a491f27279fa38fd))
* **deps:** bump deepmerge from 3.0.1 to 4.0.0 in /server ([cb0f7fd](https://github.com/camphoric/camphoric/commit/cb0f7fdfa2062924dd25f0a4eecaef2b70505d6a))
* **deps:** bump dotenv in /data in the minor-and-patch group ([8432761](https://github.com/camphoric/camphoric/commit/84327618353ecf915461f4d409ad067aeee62da6))
* **deps:** bump fast-uri from 3.1.8 to 3.1.9 in /data ([1a1f3bd](https://github.com/camphoric/camphoric/commit/1a1f3bd9c2b724da1307f6d464fc1c8508062e37))
* **deps:** bump fast-uri in /client ([e469869](https://github.com/camphoric/camphoric/commit/e469869d540ac54ffddbcb4a2e21c1882b3f2b71))
* **deps:** bump ora from 9.4.1 to 10.0.0 in /data ([453dca8](https://github.com/camphoric/camphoric/commit/453dca8a1798bf6aeb781b00c7d435e3935c98ec))
* **deps:** bump the minor-and-patch group across 1 directory with 3 updates ([8f2c402](https://github.com/camphoric/camphoric/commit/8f2c4021c047e27df45e232b403cd9ffb3796ea8))
* **deps:** bump the minor-and-patch group in /client with 19 updates ([b7faca9](https://github.com/camphoric/camphoric/commit/b7faca90852f623fb7cf77c87b0c7b478ed7ad75))
* **deps:** bump the minor-and-patch group in /client with 19 updates ([b833b27](https://github.com/camphoric/camphoric/commit/b833b2712d82fe78ecfc7004d384cd73cadacaf2))
* **deps:** bump the minor-and-patch group in /client with 4 updates ([94fd853](https://github.com/camphoric/camphoric/commit/94fd853fff76ba0459e812260e38309870072250))
* **deps:** bump the minor-and-patch group in /data with 11 updates ([7b08ea4](https://github.com/camphoric/camphoric/commit/7b08ea47e53b68bb0f0144539225beb0d3665551))
* **deps:** bump the minor-and-patch group in /data with 8 updates ([28d3e09](https://github.com/camphoric/camphoric/commit/28d3e0972c03cc86e24f0c040c40fe6f428f18fc))
* **deps:** bump the minor-and-patch group in /server with 2 updates ([caf32dc](https://github.com/camphoric/camphoric/commit/caf32dcfa40ca2458545e90e3d4f2eb74b93a525))
* **deps:** bump undici from 8.12.1 to 8.12.3 in /client ([656bc15](https://github.com/camphoric/camphoric/commit/656bc15da1408e13826d9bcd9f986f330c8350dc))
* **deps:** migrate the admin DataTable to TanStack Table v9 ([2100968](https://github.com/camphoric/camphoric/commit/21009685128e41c69218d2dde8b8f7d3c1b06076)), closes [#894](https://github.com/camphoric/camphoric/issues/894)
* **deps:** run the server on Python 3.15 ([5f906fd](https://github.com/camphoric/camphoric/commit/5f906fd634814143df75de635b5fc2780523b4ba)), closes [#951](https://github.com/camphoric/camphoric/issues/951)
* **deps:** upgrade the client to Mantine 9 ([92cbdd0](https://github.com/camphoric/camphoric/commit/92cbdd0e32f19c30234eb9c2a3327d5acdf9e0e7))
* **dev:** publish the dev VM's and compose stacks' ports on localhost only ([0c0ded2](https://github.com/camphoric/camphoric/commit/0c0ded2651965114866def29e1993a64b3bbfc4b)), closes [#813](https://github.com/camphoric/camphoric/issues/813)
* **leases:** give up late takeovers, and tie a lease to its user ([87deb23](https://github.com/camphoric/camphoric/commit/87deb232786d7ba94ffb1acd380f4d4b39c237f2)), closes [#770](https://github.com/camphoric/camphoric/issues/770)
* **live:** clear a released lease's notice at once ([5603f9c](https://github.com/camphoric/camphoric/commit/5603f9cd67dc4e748c775913c6fe256f71b78832))
* **live:** give up on a dropped listener connection within 30 seconds ([9af3fa6](https://github.com/camphoric/camphoric/commit/9af3fa6fd60d9ff467d037c47dd7c038b17a2da4))
* **live:** give up the lease after taking theirs in an edit conflict ([5603f9c](https://github.com/camphoric/camphoric/commit/5603f9cd67dc4e748c775913c6fe256f71b78832))
* **live:** keep a lodging move on screen until it's saved ([9af3fa6](https://github.com/camphoric/camphoric/commit/9af3fa6fd60d9ff467d037c47dd7c038b17a2da4))
* **live:** keep editors open when their record is deleted elsewhere ([9af3fa6](https://github.com/camphoric/camphoric/commit/9af3fa6fd60d9ff467d037c47dd7c038b17a2da4))
* **live:** notify sent invitations, and say plainly when the feed is down ([9ff6142](https://github.com/camphoric/camphoric/commit/9ff61422a6331bf19a53de56ab6cf150dec3daa6)), closes [#770](https://github.com/camphoric/camphoric/issues/770)
* **lodging:** don't count departure day as placing a camper ([bc676d6](https://github.com/camphoric/camphoric/commit/bc676d6fc39676beb1e1104f2aed76493d747b46)), closes [#826](https://github.com/camphoric/camphoric/issues/826)
* **lodging:** drop the stray space before commas in a unit's campers ([9af3fa6](https://github.com/camphoric/camphoric/commit/9af3fa6fd60d9ff467d037c47dd7c038b17a2da4))
* **lodging:** list campers in a leaf with no days as unassigned ([10f7bc0](https://github.com/camphoric/camphoric/commit/10f7bc0f099eabbb6a8647b10fe5a878c65a1870)), closes [#826](https://github.com/camphoric/camphoric/issues/826)
* **ops:** clean up the server image, dev tooling, Ansible and CI checks ([a7f27fa](https://github.com/camphoric/camphoric/commit/a7f27fa550ce67264aaad8e0499ecefe45313699)), closes [#821](https://github.com/camphoric/camphoric/issues/821)
* **ops:** collect static files and restart Django on Ansible deploys ([278ebae](https://github.com/camphoric/camphoric/commit/278ebaebc2875a9b6eb4c85a697570edb521f9c9)), closes [#827](https://github.com/camphoric/camphoric/issues/827)
* **ops:** fail a partial live-data restore and remove the dump from the VM ([c409d07](https://github.com/camphoric/camphoric/commit/c409d075ef01ae2eba455a09b8241dd8837757eb)), closes [#816](https://github.com/camphoric/camphoric/issues/816)
* **ops:** keep a live-data restore from emailing real people ([c409d07](https://github.com/camphoric/camphoric/commit/c409d075ef01ae2eba455a09b8241dd8837757eb)), closes [#799](https://github.com/camphoric/camphoric/issues/799)
* **ops:** keep the database volume in remove-all-docker-artifacts ([9616509](https://github.com/camphoric/camphoric/commit/961650931a82c86b9550376d98e00683f9dc1f43)), closes [#821](https://github.com/camphoric/camphoric/issues/821)
* **ops:** leave no window where a restore's worker can send live email ([c3db1f5](https://github.com/camphoric/camphoric/commit/c3db1f52b4345fb2f9c024cf14d2d58a3ca7eb44)), closes [#799](https://github.com/camphoric/camphoric/issues/799)
* **ops:** leave the environment and secrets to the role defaults ([a01e1c8](https://github.com/camphoric/camphoric/commit/a01e1c8ca0134302e23ee835ec57e671724c3dc1)), closes [#812](https://github.com/camphoric/camphoric/issues/812)
* **ops:** refuse placeholder secrets outside development ([d561c84](https://github.com/camphoric/camphoric/commit/d561c84108555c8633d8f5296d87c3e6372f88cd)), closes [#812](https://github.com/camphoric/camphoric/issues/812)
* **ops:** restart Django even when an Ansible deploy fails part-way ([a793192](https://github.com/camphoric/camphoric/commit/a7931921a1aa3049c26353ae16da67fc64b3d63a)), closes [#827](https://github.com/camphoric/camphoric/issues/827)
* **payments:** don't book a pending PayPal capture as a payment ([f02c362](https://github.com/camphoric/camphoric/commit/f02c36295b1a86ed89bac8fa73bd0e297e11b8c2)), closes [#767](https://github.com/camphoric/camphoric/issues/767) [#819](https://github.com/camphoric/camphoric/issues/819)
* **payments:** freeze a held invoice's amount, payments and registration ([311f2dc](https://github.com/camphoric/camphoric/commit/311f2dc88837b037ca7d59c067474548d4a29c6d)), closes [#767](https://github.com/camphoric/camphoric/issues/767)
* **payments:** guard refund records against PayPal's reply, races and deleted payments ([8b0b695](https://github.com/camphoric/camphoric/commit/8b0b695e69bce23e32530710292909ec33a0cd09))
* **payments:** hold an invoice while PayPal is processing a payment on it ([5c07b84](https://github.com/camphoric/camphoric/commit/5c07b84ae916580d7dd7ddef5ee6a76aba5cee42)), closes [#767](https://github.com/camphoric/camphoric/issues/767)
* **payments:** hold the overdue confirmation while a recent PayPal order is pending ([ffbcab9](https://github.com/camphoric/camphoric/commit/ffbcab93f02f1f3a430ce84cf14d6d9ed12a07c3))
* **payments:** keep a held invoice checkable and show it as held ([1b153c6](https://github.com/camphoric/camphoric/commit/1b153c6d65b8fb3443282fcd785de43f66b7bfaf)), closes [#767](https://github.com/camphoric/camphoric/issues/767)
* **payments:** record a pending capture's fee as its order asked it ([3fe357e](https://github.com/camphoric/camphoric/commit/3fe357e1ec3dbc327201ff53c025d01c5560e674)), closes [#767](https://github.com/camphoric/camphoric/issues/767)
* **payments:** record PayPal refunds for what PayPal refunded ([ffbcab9](https://github.com/camphoric/camphoric/commit/ffbcab93f02f1f3a430ce84cf14d6d9ed12a07c3)), closes [#767](https://github.com/camphoric/camphoric/issues/767)
* **payments:** report a capture or refund PayPal made that couldn't be recorded ([ffbcab9](https://github.com/camphoric/camphoric/commit/ffbcab93f02f1f3a430ce84cf14d6d9ed12a07c3))
* **payments:** return the recorded refund when a full refund is retried ([a9e0250](https://github.com/camphoric/camphoric/commit/a9e025092e8539c81869899be918b4fdcc230df0)), closes [#817](https://github.com/camphoric/camphoric/issues/817) [#819](https://github.com/camphoric/camphoric/issues/819)
* **payments:** validate PayPal order ids before using them ([cb1060e](https://github.com/camphoric/camphoric/commit/cb1060e2f71262dfbbd477b2d631348dbc5dd59c))
* **refunds:** keep a refund request id for each payment in the dialog ([59ca99b](https://github.com/camphoric/camphoric/commit/59ca99b09b7fcc7eb8cd6a03c35ae2734e9e72e1))
* **register:** commit a PayPal capture before confirming it ([3f53ee8](https://github.com/camphoric/camphoric/commit/3f53ee8e9726f18a07f6e946b869342911794234)), closes [#804](https://github.com/camphoric/camphoric/issues/804) [#819](https://github.com/camphoric/camphoric/issues/819)
* **register:** don't resume another tab's registration after one is found gone ([dad6679](https://github.com/camphoric/camphoric/commit/dad667900a9ed4ac897f0ccf5dda825858917cfb)), closes [#769](https://github.com/camphoric/camphoric/issues/769)
* **register:** give the lodging picker's dropdowns accessible names ([64e2fa0](https://github.com/camphoric/camphoric/commit/64e2fa00a5c73f4acdbdf3a2478aebd3ada7ffbd)), closes [#811](https://github.com/camphoric/camphoric/issues/811)
* **register:** keep the confirmation page up when site data is blocked ([eec01cf](https://github.com/camphoric/camphoric/commit/eec01cffa72795286a4ec88873abe271c9f151bc)), closes [#820](https://github.com/camphoric/camphoric/issues/820)
* **register:** keep the invitation code on every register step change ([7ce020d](https://github.com/camphoric/camphoric/commit/7ce020de8308f6842936b8a905e2c10231f0614e))
* **register:** key saved registration data on the event id ([eec01cf](https://github.com/camphoric/camphoric/commit/eec01cffa72795286a4ec88873abe271c9f151bc))
* **register:** key the register config by the router's parsed search ([5c95bd4](https://github.com/camphoric/camphoric/commit/5c95bd4676e509234726c43ceda671e91ecbecf4))
* **register:** let Check PayPal order settle a capture, and cap the sweep ([a6a6fa0](https://github.com/camphoric/camphoric/commit/a6a6fa0664379247789a13309e35db3d0b4db07c)), closes [#804](https://github.com/camphoric/camphoric/issues/804) [#819](https://github.com/camphoric/camphoric/issues/819)
* **register:** price an applied promo code against the current form ([eec01cf](https://github.com/camphoric/camphoric/commit/eec01cffa72795286a4ec88873abe271c9f151bc))
* **register:** refuse only lodging the form shows as full ([1ba6d06](https://github.com/camphoric/camphoric/commit/1ba6d06d93aa8e64bda3577b7d956423bdf599eb)), closes [#795](https://github.com/camphoric/camphoric/issues/795)
* **register:** save a new registration all or nothing, and price it once ([30c27ee](https://github.com/camphoric/camphoric/commit/30c27eec7811799b10ed48443bb7bd49a9bde66a)), closes [#819](https://github.com/camphoric/camphoric/issues/819) [#806](https://github.com/camphoric/camphoric/issues/806)
* **register:** scope the payment steps' registration lookup to the event ([cb1060e](https://github.com/camphoric/camphoric/commit/cb1060e2f71262dfbbd477b2d631348dbc5dd59c))
* **register:** send a registrant whose saved registration is gone back to the form ([866241c](https://github.com/camphoric/camphoric/commit/866241c20e6b01e4672519f2e341449f7f4c237b)), closes [#769](https://github.com/camphoric/camphoric/issues/769)
* **register:** still resume a registration saved under the old storage key ([7d7ca54](https://github.com/camphoric/camphoric/commit/7d7ca54592111d8892cf74c4facb02267e002d63)), closes [#820](https://github.com/camphoric/camphoric/issues/820)
* **register:** stop the lodging picker repeating its section's title ([7c6162d](https://github.com/camphoric/camphoric/commit/7c6162d0f8c8e05fe42ed493c69cb99d600a7b59)), closes [#811](https://github.com/camphoric/camphoric/issues/811)
* **register:** sweep the order whose capture started, not the pending one ([c9792cd](https://github.com/camphoric/camphoric/commit/c9792cdee36daaeb78ddca40119d1fa7555f3051)), closes [#804](https://github.com/camphoric/camphoric/issues/804) [#819](https://github.com/camphoric/camphoric/issues/819)
* **register:** validate and lock the requested lodging on the server ([f20522a](https://github.com/camphoric/camphoric/commit/f20522a3e58d099a959ca60c9d7852dafbd035c8)), closes [#819](https://github.com/camphoric/camphoric/issues/819) [#795](https://github.com/camphoric/camphoric/issues/795)
* **registration:** choose a draft's uuid before its first save ([264cc59](https://github.com/camphoric/camphoric/commit/264cc59ffb3e65d19d8c02a81a1f9e3df78d5b32)), closes [#953](https://github.com/camphoric/camphoric/issues/953)
* **registration:** don't let a stuck save hold up sending the form ([5545d41](https://github.com/camphoric/camphoric/commit/5545d4137d147ddfe5ff1200f9255ab7f09212b0))
* **registration:** don't save edits over a registration already sent ([5545d41](https://github.com/camphoric/camphoric/commit/5545d4137d147ddfe5ff1200f9255ab7f09212b0))
* **registration:** ignore a save that answers after it was given up on ([26d2974](https://github.com/camphoric/camphoric/commit/26d2974d971dcad4ac7a19a118f32d6b3adc6e06))
* **registration:** keep the amount-changed notice when the total crosses zero ([26d2974](https://github.com/camphoric/camphoric/commit/26d2974d971dcad4ac7a19a118f32d6b3adc6e06))
* **registration:** send a change made during a save once the page is hidden ([264cc59](https://github.com/camphoric/camphoric/commit/264cc59ffb3e65d19d8c02a81a1f9e3df78d5b32)), closes [#954](https://github.com/camphoric/camphoric/issues/954)
* **reports:** keep printed reports within the page and the print intact ([acac44d](https://github.com/camphoric/camphoric/commit/acac44d0e6583606eb2a9a2c8e2d15b6868fe3c2))
* **server:** stop runaway recursion and filters, and bound queued requests ([46314a1](https://github.com/camphoric/camphoric/commit/46314a1208ca6595480a2b13b58d147efc5bf6ba)), closes [#770](https://github.com/camphoric/camphoric/issues/770)


### Performance Improvements

* **admin:** fetch only a registration type's invitations for its email preview ([c00fd0d](https://github.com/camphoric/camphoric/commit/c00fd0d8922ec4b5013dcce40ab962571baae7ee)), closes [#935](https://github.com/camphoric/camphoric/issues/935)
* **ansible:** skip repeated steps on a full provision ([1cab471](https://github.com/camphoric/camphoric/commit/1cab4717be4f625e4d53f64c325f1eda7dc519f8))

## [0.14.0](https://github.com/camphoric/camphoric/compare/v0.13.0...v0.14.0) (2026-10-15)


### Features

* **server:** refuse forms and pricing that leave a priced answer unset ([9eb137a](https://github.com/camphoric/camphoric/commit/9eb137ae8f56175868ddfaefd4b6b7bd2377422a))


### Bug Fixes

* **admin:** let admin tables move past page 1 ([d10e40c](https://github.com/camphoric/camphoric/commit/d10e40cd33bb0c562daab1b964e2ab48160ee0b2)), closes [#775](https://github.com/camphoric/camphoric/issues/775)
* **deps:** bump handlebars from 4.7.9 to 4.7.10 in /client_v2 ([#779](https://github.com/camphoric/camphoric/issues/779)) ([150455e](https://github.com/camphoric/camphoric/commit/150455e1fc2f7ea4c5a807c705638512d67684f4))
* **harmony:** call the private room option a single room ([d8fdf65](https://github.com/camphoric/camphoric/commit/d8fdf65417f8cab0deda3ab78b9305e5419094fb)), closes [#776](https://github.com/camphoric/camphoric/issues/776)
* **harmony:** make the camper age default one of its choices ([4599e06](https://github.com/camphoric/camphoric/commit/4599e06ed719f2fcd3a6f822cbff2304e3d91db1))
* **harmony:** price a camper without an age as an adult, and require it ([9eb137a](https://github.com/camphoric/camphoric/commit/9eb137ae8f56175868ddfaefd4b6b7bd2377422a)), closes [#771](https://github.com/camphoric/camphoric/issues/771)
* **payments:** keep a registrar's change to the registration invoice ([4a48faf](https://github.com/camphoric/camphoric/commit/4a48faf62463cd55c649dc9c71423beb28f071db)), closes [#766](https://github.com/camphoric/camphoric/issues/766)
* **payments:** show what an organizer set, and keep their invoice ([208457f](https://github.com/camphoric/camphoric/commit/208457f50548a605a623cc0322b47b19e2e52ccc)), closes [#766](https://github.com/camphoric/camphoric/issues/766)
* **server:** close gaps in the pricing-input check found in review ([8194c92](https://github.com/camphoric/camphoric/commit/8194c927a94ba29c2add244403cb8a7c60f2f723)), closes [#771](https://github.com/camphoric/camphoric/issues/771)

## [0.13.0](https://github.com/camphoric/camphoric/compare/v0.12.0...v0.13.0) (2026-10-06)


### Features

* **client_v2:** add a light/dark/system toggle ([eb0f4f9](https://github.com/camphoric/camphoric/commit/eb0f4f9b5f2d43ba793f6229759705d0d34cd230))
* **client_v2:** keep Save in view on admin edit screens ([edb103d](https://github.com/camphoric/camphoric/commit/edb103d99bc92ac2924b7be1c611f4ba54bf2d21)), closes [#757](https://github.com/camphoric/camphoric/issues/757)
* **client_v2:** set a camper's days present from their record ([534c962](https://github.com/camphoric/camphoric/commit/534c962945eaaaede4dee4d36af773e7062605d4))
* show the release version in the admin header ([5fefe0b](https://github.com/camphoric/camphoric/commit/5fefe0bff6d9e1f194359006823dc96ffc2bda80))


### Bug Fixes

* **client_v2:** follow the OS light/dark preference ([a137681](https://github.com/camphoric/camphoric/commit/a13768102057d27b7e6937f05d375dfe0ed75de8))
* **client_v2:** keep a dropdown's answer when it's chosen again ([28eb2ae](https://github.com/camphoric/camphoric/commit/28eb2ae1383e23bec19ce3d15738faa0a956fe78)), closes [#743](https://github.com/camphoric/camphoric/issues/743)
* **client_v2:** keep the admin headers on one line on phones ([d0fe9e4](https://github.com/camphoric/camphoric/commit/d0fe9e44df0aed0c918cdfac7a37facfdf6b9f6f)), closes [#755](https://github.com/camphoric/camphoric/issues/755)
* **client_v2:** keep the registration's details when resuming payment ([41b3587](https://github.com/camphoric/camphoric/commit/41b3587e8b60b049dc88a4d8ce22fd21298aeaec)), closes [#761](https://github.com/camphoric/camphoric/issues/761)
* **client_v2:** say when PayPal's buttons can't load ([5539df3](https://github.com/camphoric/camphoric/commit/5539df3b5e5cac6bc3981c5b182f37f5dad7b322))
* **harmony:** add workshop signup deadline to confirmation email ([7ba8c97](https://github.com/camphoric/camphoric/commit/7ba8c97aa3990e88f70093868a856b56dfc25849)), closes [#742](https://github.com/camphoric/camphoric/issues/742)
* **harmony:** require an answer to first time at camp ([6f833f1](https://github.com/camphoric/camphoric/commit/6f833f17c90370b89143877384fa64afd1259625)), closes [#743](https://github.com/camphoric/camphoric/issues/743)
* **harmony:** word the confirmation for an unfinished online payment ([9e08d05](https://github.com/camphoric/camphoric/commit/9e08d0557079045eb9f78f18c0230abae9edb9cd)), closes [#759](https://github.com/camphoric/camphoric/issues/759)
* say how they paid after an abandoned PayPal attempt ([8d1eb1a](https://github.com/camphoric/camphoric/commit/8d1eb1af8da9bbfb327d2ec74e9190f2b6b8e8e8)), closes [#758](https://github.com/camphoric/camphoric/issues/758) [#759](https://github.com/camphoric/camphoric/issues/759)

## [0.12.0](https://github.com/camphoric/camphoric/compare/v0.11.0...v0.12.0) (2026-10-06)


### ⚠ BREAKING CHANGES

* **server:** registration_start/registration_end must be written as ISO timestamps with an offset; a plain YYYY-MM-DD is refused.

### Bug Fixes

* **client_v2:** keep the country when a phone number is autofilled ([04df400](https://github.com/camphoric/camphoric/commit/04df4004e965973e6decd151f7b4affe05e2978d)), closes [#746](https://github.com/camphoric/camphoric/issues/746)
* **client_v2:** pick the registration window in the camp's time zone ([88fa97a](https://github.com/camphoric/camphoric/commit/88fa97a2bd88c04c841e607f6820a5fb231a6ab5))
* **data:** import the registration window as timestamps ([9118269](https://github.com/camphoric/camphoric/commit/91182693857bfd0df40c73cbbadaced7679c4c4c))
* **server:** make the registration window date and time, in the event's time zone ([55af16a](https://github.com/camphoric/camphoric/commit/55af16ab4528407583011f59714456d21ab6f500)), closes [#744](https://github.com/camphoric/camphoric/issues/744)

## [0.11.0](https://github.com/camphoric/camphoric/compare/v0.10.1...v0.11.0) (2026-10-05)


### ⚠ BREAKING CHANGES

* **client_v2:** needs the server's invoice API.
* **server:** the register payment step takes paymentOption and paypalOrderId; Registration loses payment_type, initial_payment and paypal_response; Payment.paypal_order_details is renamed paypal_response.

### Features

* **client_v2:** add a Markdown tab to Template Help ([fbe82a4](https://github.com/camphoric/camphoric/commit/fbe82a45370b655627bcd071b10787764668cfa7))
* **client_v2:** ask before leaving Home with any unsaved change ([73f3995](https://github.com/camphoric/camphoric/commit/73f399530e158acfcc703501c7b22aa3a4f7769e))
* **client_v2:** ask before leaving unsaved template changes ([637f083](https://github.com/camphoric/camphoric/commit/637f083d36105abbe8d21a6ce6c3e79518ff0db6))
* **client_v2:** call a signed-out change's author "Anonymous User" ([b49b291](https://github.com/camphoric/camphoric/commit/b49b2919c13f1cd82207395a504d9ac1dbb66330))
* **client_v2:** head each section of a JSON diff with where it is ([6fd0f8d](https://github.com/camphoric/camphoric/commit/6fd0f8dc6ca97a9bbb693471c6f0718424f224a5))
* **client_v2:** make, send and pay invoices ([0579060](https://github.com/camphoric/camphoric/commit/0579060290669c8fbc2b7db218ce739bc9be1ad1))
* **client_v2:** open Users as an overlay over the current page ([dd3d49d](https://github.com/camphoric/camphoric/commit/dd3d49d5981d196872f4f0494608d0fa3776f079))
* **client_v2:** pay with server payment options; manage invoices ([86ec0a8](https://github.com/camphoric/camphoric/commit/86ec0a8d2f9079d7b6802daf39f62a1f5354e2ca))
* document the methods of Python values in Jinja templates ([aa85c39](https://github.com/camphoric/camphoric/commit/aa85c396da5ed0b74abd915e750132c12392319e)), closes [#738](https://github.com/camphoric/camphoric/issues/738)
* **server:** admin invoices, invoice emails and a public pay page ([9f69236](https://github.com/camphoric/camphoric/commit/9f692361d82bd8f46c5e822728cdb55bb1f4d3d9)), closes [#670](https://github.com/camphoric/camphoric/issues/670) [#623](https://github.com/camphoric/camphoric/issues/623)
* **server:** keep every payment on an invoice, charge handling per invoice ([8eb1f26](https://github.com/camphoric/camphoric/commit/8eb1f263f6458a794ca742953afd0a56eec37c11))
* show a user's change history in Users, with diffs of long changes ([4f97fec](https://github.com/camphoric/camphoric/commit/4f97fec6ddeb6b587dcc935c540794ed5838d097))


### Bug Fixes

* **client_v2:** don't nest a heading in the Users overlay's title ([58e0954](https://github.com/camphoric/camphoric/commit/58e0954e72224d52b4de0cc4876f0500fc75afb6))
* **client_v2:** label the registrations list's amount column "Total" ([d926a84](https://github.com/camphoric/camphoric/commit/d926a84ff727cf93706ad39509cf5fed4e922e12))
* **client_v2:** put the event chooser's back arrow left of the title ([feef422](https://github.com/camphoric/camphoric/commit/feef4225e35e3adadc2f9d1b1d36d5339ead5b26))
* **client_v2:** write and read search params as plain strings ([6a3711e](https://github.com/camphoric/camphoric/commit/6a3711edf86cf2ea34f06b12a633c8471eb5ce26))
* **harmony:** show tuition in the Camperships Awarded report ([f7da741](https://github.com/camphoric/camphoric/commit/f7da741479077cec0faf2f48a23880afde6be07c))

## [0.10.1](https://github.com/camphoric/camphoric/compare/v0.10.0...v0.10.1) (2026-10-02)


### Bug Fixes

* **harmony:** show the camper fees total in confirmation email ([e9a5950](https://github.com/camphoric/camphoric/commit/e9a59507d386defd67972fe695a5d1cf680f4253))

## [0.10.0](https://github.com/camphoric/camphoric/compare/v0.9.0...v0.10.0) (2026-10-02)


### Features

* **client_v2:** collapse sections of the lodging hierarchy ([f89f9ef](https://github.com/camphoric/camphoric/commit/f89f9ef3d3b105b38ff4044e15a1e7a8d3b5f033))
* **client_v2:** give the template editor room to write ([9767d49](https://github.com/camphoric/camphoric/commit/9767d494bf5eafd1035d9335043465120aceba58))
* **client_v2:** go back to organization selection from the event chooser ([991079c](https://github.com/camphoric/camphoric/commit/991079c70313f9f75448bb9eb6bf4e22d099683d))
* **client_v2:** list a unit's campers on one line in the lodging hierarchy ([4539b56](https://github.com/camphoric/camphoric/commit/4539b569bd685add64897b3cb7330ba819f8758e))
* **client_v2:** lodging notes and node details on the hierarchy and timeline ([c8c27d9](https://github.com/camphoric/camphoric/commit/c8c27d961e61e7265fa9b8a991c274727cd947a9))
* **client_v2:** rename the lodging views and offer Edit on both ([f1d1b9c](https://github.com/camphoric/camphoric/commit/f1d1b9c1804f45f466c2a959aedb03be0136122f))
* **client_v2:** show a camper's lodging in the camper editor ([34898f0](https://github.com/camphoric/camphoric/commit/34898f09a3a0f0de562487f545ba79ab53c113e5))
* **client_v2:** widen the camper and registration editors ([0ec08c1](https://github.com/camphoric/camphoric/commit/0ec08c172dba7609178afad584db6f275369d308))
* keep the handling fee paid online, and round it alike everywhere ([c56e87c](https://github.com/camphoric/camphoric/commit/c56e87c21b15959fb798aa934dd0c1ea5dc47596)), closes [#622](https://github.com/camphoric/camphoric/issues/622)
* **server:** delete abandoned registrations nightly ([b036d9c](https://github.com/camphoric/camphoric/commit/b036d9c18672bb1df5990bb41fab8fa0ddc8925e)), closes [#339](https://github.com/camphoric/camphoric/issues/339)
* **server:** require a total in camper and registration pricing logic ([4dbec71](https://github.com/camphoric/camphoric/commit/4dbec71e1d7179c77a40d574c4682c3ed0b40ca3))


### Bug Fixes

* **client_v2:** keep PayPal's card form usable on the payment page ([0ec2402](https://github.com/camphoric/camphoric/commit/0ec24023154a17b5430aee07db0b9f252681211a)), closes [#646](https://github.com/camphoric/camphoric/issues/646)
* **client_v2:** scroll rendered reports in their own area ([7cb03dc](https://github.com/camphoric/camphoric/commit/7cb03dc4a85b16933dd43a170724191a167a4c22))
* **client_v2:** stop timeline stays flashing back after a change ([abb63db](https://github.com/camphoric/camphoric/commit/abb63db0fb30e9c09b065d089a800cc8bae611fc))
* **data:** import lodging notes ([fb6e31b](https://github.com/camphoric/camphoric/commit/fb6e31b051b3ffab5dd994ed03ecc2e216db09b4))
* **docker:** make the postgres healthcheck work on Alpine ([07d3755](https://github.com/camphoric/camphoric/commit/07d3755942f11427a6eeb1a0a5ea85aba5640d08))
* **harmony:** show private room request in confirmation email ([b32be25](https://github.com/camphoric/camphoric/commit/b32be2521ced9fdf6c8a4e1f5b5410bcff880a4b)), closes [#733](https://github.com/camphoric/camphoric/issues/733)
* **server:** validate registrations as JSON Schema draft 7 ([426dfcd](https://github.com/camphoric/camphoric/commit/426dfcdf2e17cfc49dfe9dd8342f4c32c8e438d7))

## [0.9.0](https://github.com/camphoric/camphoric/compare/v0.8.1...v0.9.0) (2026-10-01)


### Features

* **client_v2:** enter and manage promo codes ([36b9171](https://github.com/camphoric/camphoric/commit/36b9171a4b7fe043094369cc2344777aa03bb92f)), closes [#651](https://github.com/camphoric/camphoric/issues/651)
* **client_v2:** rework lodging assignment for placing campers ([83294af](https://github.com/camphoric/camphoric/commit/83294af838b93b1dd502de925d1b9d576c05cc68)), closes [#705](https://github.com/camphoric/camphoric/issues/705)
* **client_v2:** show the event in the admin header and keep tabs in the URL ([42af5b7](https://github.com/camphoric/camphoric/commit/42af5b78eb28cbc7896fd8e034d690da632cdc3f))
* **server:** add promo codes for registration ([39eff1c](https://github.com/camphoric/camphoric/commit/39eff1cc3135e63b878e1f120f68ad35c913807a)), closes [#651](https://github.com/camphoric/camphoric/issues/651)


### Bug Fixes

* **ansible:** migrate before loading sample data ([da9ed7b](https://github.com/camphoric/camphoric/commit/da9ed7bc2d30f23551cdef6f6d87ce2be1b72150))
* **client_v2:** list lodging units in tree order ([dfd1930](https://github.com/camphoric/camphoric/commit/dfd1930c9b82b63c0a1b5251746f5c89673aac98))
* **client_v2:** never price a camper or registration below zero ([18b794d](https://github.com/camphoric/camphoric/commit/18b794d4be1e9bc5b975cf8c6491000e7d276d1a)), closes [#714](https://github.com/camphoric/camphoric/issues/714)
* **client_v2:** save checkbox choices in option order ([e3d1555](https://github.com/camphoric/camphoric/commit/e3d155533f243515fed6ae433644caa10bd777e1)), closes [#708](https://github.com/camphoric/camphoric/issues/708)
* **client_v2:** show the description on checkbox fields ([d9f5d7c](https://github.com/camphoric/camphoric/commit/d9f5d7c9b9219404d324d5a396c58f9e71d72a50))
* **client_v2:** type the tab search reducer's params as strings ([8798f8d](https://github.com/camphoric/camphoric/commit/8798f8d07e683952033969f8859c2b08145f7d44))
* **deps:** bump @tanstack/react-router ([778b007](https://github.com/camphoric/camphoric/commit/778b00712b7528f2cb3691321ff10e4d8571cac8))
* **deps:** bump chalk in /data in the minor-and-patch group ([224928e](https://github.com/camphoric/camphoric/commit/224928ee154e921eee573dfaa4e0a48c12466a0a))
* **deps:** bump inquirer from 12.11.1 to 14.2.2 in /data ([ce29b38](https://github.com/camphoric/camphoric/commit/ce29b382b9ee553e6d11fdb496d118ee82ebbbd8))
* **deps:** bump ora from 8.1.0 to 9.4.1 in /data ([ef85db9](https://github.com/camphoric/camphoric/commit/ef85db90e7f88c1eb181c781627215190f5f2932))
* **harmony:** change lodging description ([f53a326](https://github.com/camphoric/camphoric/commit/f53a326a4d8da5367a3ebcad628a7ff45bfb9556)), closes [#711](https://github.com/camphoric/camphoric/issues/711)
* **harmony:** change title/desc for attendance ([1ad56ba](https://github.com/camphoric/camphoric/commit/1ad56ba5b8c86ac66d4ca21cd2736b2ae1d50021)), closes [#710](https://github.com/camphoric/camphoric/issues/710)
* **harmony:** fix dates for Camp Harmony 2026 ([51a1cf9](https://github.com/camphoric/camphoric/commit/51a1cf998ef871a898b7acbec97146cb2e4d2377)), closes [#709](https://github.com/camphoric/camphoric/issues/709)
* **harmony:** fix workshop form text ([f0acbb3](https://github.com/camphoric/camphoric/commit/f0acbb33114f2daae929134dfdd30e3267cbf0ba)), closes [#713](https://github.com/camphoric/camphoric/issues/713)
* **harmony:** text changes to confirmation email ([dce5e5b](https://github.com/camphoric/camphoric/commit/dce5e5b1f5e675f1873e45535a62fd21de26fe93)), closes [#712](https://github.com/camphoric/camphoric/issues/712)
* **server:** never price a camper or registration below zero ([881b7fd](https://github.com/camphoric/camphoric/commit/881b7fdc62f4ecde02552d522a4c9a25f1a64142)), closes [#714](https://github.com/camphoric/camphoric/issues/714)

## [0.8.1](https://github.com/camphoric/camphoric/compare/v0.8.0...v0.8.1) (2026-09-29)


### Bug Fixes

* **client_v2:** bundle Monaco instead of loading it from a CDN ([10916a5](https://github.com/camphoric/camphoric/commit/10916a5bed3276db56cd713666e40cb14a9d371a))
* **client_v2:** keep Monaco editors from dropping fast keystrokes ([bd659ef](https://github.com/camphoric/camphoric/commit/bd659eff71000a4e75a90ec51c408d54d88f5597))
* **client_v2:** show campers on a lodging branch as unassigned ([9908393](https://github.com/camphoric/camphoric/commit/9908393a014e7d12ee5ef1a5bd629c8080815b5d))
* **client_v2:** show campers placed above a leaf as Unassigned ([67c2835](https://github.com/camphoric/camphoric/commit/67c2835437813cf9fe6641b083ab27087fd70196))
* **deps:** bump chalk from 5.3.0 to 6.0.0 in /data ([78ef754](https://github.com/camphoric/camphoric/commit/78ef7541fdde157e74b50223e164436529d89595))
* **deps:** bump dotenv from 16.4.5 to 18.0.4 in /data ([1e46eb4](https://github.com/camphoric/camphoric/commit/1e46eb47d923368b3abfe4b2373b67c06ce078ee))
* **deps:** bump moment in /data in the minor-and-patch group ([c40a38c](https://github.com/camphoric/camphoric/commit/c40a38ce945ef547072599db7f2d871f08ba2460))
* **deps:** bump the minor-and-patch group in /client_v2 with 18 updates ([be08172](https://github.com/camphoric/camphoric/commit/be08172ca864c5142fbabc9ebee343764acce9ee))
* **deps:** refresh client_v2 and data lockfiles for security fixes ([59a8e87](https://github.com/camphoric/camphoric/commit/59a8e871582a672efecd9f5e1760c93d15ef917e))
* **deps:** upgrade inquirer to 12 in the data importer ([78708ee](https://github.com/camphoric/camphoric/commit/78708ee59e886b7a5e4d1aaf540ec4f443116ee3))
* **deps:** upgrade vitest to 4.1.11 in client_v2 ([48f9e0c](https://github.com/camphoric/camphoric/commit/48f9e0c7622b10995b607a7b0a172935d0b589ae))

## [0.8.0](https://github.com/camphoric/camphoric/compare/v0.7.0...v0.8.0) (2026-09-27)


### ⚠ BREAKING CHANGES

* **api:** DELETE on registrations, campers and payments no longer removes the rows, and deleted_at can no longer be written.
* **api:** DELETE on events is Admin-only and refused once anyone has registered; deleting a lodging, registration type or deposit no longer deletes campers, registrations or payments; deleting a charge type in use is a 409.
* **auth:** /api/users/ has a new contract. It requires email and role, and accepts only the managed fields; is_staff, is_superuser, groups and user_permissions can't be written.
* **auth:** the admin API needs a Camphoric permission group, not just is_staff. Staff accounts that aren't superusers become Registrars through the migration; staff created later need a group.

### Features

* **api:** give invitations their registration link, and fix adding campers ([84fd347](https://github.com/camphoric/camphoric/commit/84fd34772d957a018ccfd8d155ce305ec0616e45)), closes [#486](https://github.com/camphoric/camphoric/issues/486)
* **api:** soft-delete registrations, campers and payments, with restore ([f4477cd](https://github.com/camphoric/camphoric/commit/f4477cd426932e7d8fc6eec8570490dbeac513a3)), closes [#652](https://github.com/camphoric/camphoric/issues/652)
* **audit:** record who changed what in the admin ([954feb6](https://github.com/camphoric/camphoric/commit/954feb67892e0dbbd697a8d3392af9c7f818b828)), closes [#652](https://github.com/camphoric/camphoric/issues/652)
* **auth:** add Admin, Registrar and Reporter roles ([6dd4dde](https://github.com/camphoric/camphoric/commit/6dd4dde46c0df7578fa5d4d43f9698d3927aa62e))
* **auth:** manage users, reset passwords by emailed link, and let superusers set passwords ([c76406f](https://github.com/camphoric/camphoric/commit/c76406fb4dd2fc503faa62db285f0d08c88076ad))
* **client_v2:** add a camper to a registration, and copy an invitation's link ([6ae523b](https://github.com/camphoric/camphoric/commit/6ae523ba1421dc2d0a97c13e928f02c2b1b36b96)), closes [#486](https://github.com/camphoric/camphoric/issues/486)
* **client_v2:** add user and organization administration and password pages ([3fe8d14](https://github.com/camphoric/camphoric/commit/3fe8d14aca7321782e639618d1b302829ad76f93))
* **client_v2:** make the admin read-only for Reporters ([0e75f80](https://github.com/camphoric/camphoric/commit/0e75f801a42724e938d4d3c139b3c5e737de2353))
* **client_v2:** override a registration's or camper's price lines ([6eb3ba5](https://github.com/camphoric/camphoric/commit/6eb3ba5d963ddf2fb1e5676e3fe38c3a4be1fe78)), closes [#667](https://github.com/camphoric/camphoric/issues/667)
* **client_v2:** show change history and restore deleted registrations, campers and payments ([9eea923](https://github.com/camphoric/camphoric/commit/9eea923abbfc08850c25b578b025a3e8bf202c8c)), closes [#652](https://github.com/camphoric/camphoric/issues/652)
* **lodging:** let organizers mark lodging full or open ([302b438](https://github.com/camphoric/camphoric/commit/302b438281d5e9ad688f891fb906a1c0a4e3640d)), closes [#602](https://github.com/camphoric/camphoric/issues/602)
* **pricing:** let registrars override a price line ([7767803](https://github.com/camphoric/camphoric/commit/77678030ddcc074d88061b854ea678c8eb45f0bd)), closes [#667](https://github.com/camphoric/camphoric/issues/667)


### Bug Fixes

* **api:** refuse public registrations outside the registration dates without an invitation ([ce63fff](https://github.com/camphoric/camphoric/commit/ce63fff3ad1b790eb37352615054a11538b21b50)), closes [#296](https://github.com/camphoric/camphoric/issues/296)
* **api:** say why a registration's invitation was rejected ([4152a49](https://github.com/camphoric/camphoric/commit/4152a4901d69c2c3c585bbbcfb928843b339599e))
* **api:** stop deletes from removing registrations, campers and payments ([f2c8e13](https://github.com/camphoric/camphoric/commit/f2c8e13f2e8a8f718c1456e6ea1f301af3fe5b90)), closes [#652](https://github.com/camphoric/camphoric/issues/652)
* **audit:** name a deleted user by their email in histories ([6009587](https://github.com/camphoric/camphoric/commit/6009587a6c310e1a4e0b309b2a3b2f991a4bc004)), closes [#652](https://github.com/camphoric/camphoric/issues/652)
* **client_v2:** allow negative custom charges for discounts and credits ([a087cab](https://github.com/camphoric/camphoric/commit/a087cab3f5574ba734233e5f525d44c4c73d28dd)), closes [#671](https://github.com/camphoric/camphoric/issues/671)
* **client_v2:** disable the Address field's inputs in a disabled form ([5a2bc43](https://github.com/camphoric/camphoric/commit/5a2bc436bd9d6b5006e5b0ecd6aa6dba8b2a295f))
* **client_v2:** lay out list fields like sections, one box per item ([d025540](https://github.com/camphoric/camphoric/commit/d0255404f94b63d50e30c7cda03de8a1dfbcfac2))
* **client_v2:** leave $0 lines out of the registration review's pricing ([fcd4474](https://github.com/camphoric/camphoric/commit/fcd44749c8b91fc48575e3ff0e1ffc37dffc8f2e)), closes [#666](https://github.com/camphoric/camphoric/issues/666)
* **client_v2:** replace Lark-only camper columns with requested lodging and fellow campers ([452e3b1](https://github.com/camphoric/camphoric/commit/452e3b1bdc90b03fa93cbf20c94b2b6e06836501))
* **client_v2:** say "View" rather than "Edit" on automatic email links for Reporters ([3983bfb](https://github.com/camphoric/camphoric/commit/3983bfbca45063eb57ec6902004538005e3792c6))
* **data:** stop printing blank names for Lark parking passes ([4f8e33d](https://github.com/camphoric/camphoric/commit/4f8e33d6eff81677f36049eaf8fd13a5ada2bb1e)), closes [#672](https://github.com/camphoric/camphoric/issues/672)

## [0.7.0](https://github.com/camphoric/camphoric/compare/v0.6.0...v0.7.0) (2026-09-26)


### ⚠ BREAKING CHANGES

* **email:** the /api/bulkemailtasks/, /api/bulkemailrecipients/ and /api/events/<id>/bulkemail/recipients endpoints and the send_bulk_email command are removed, and existing bulk email tasks are deleted by migration 0067. Use email templates with purpose "group" and /api/emailtemplates/<id>/send/ instead.
* **email:** events and registration types no longer have confirmation_email_subject/template/engine or invitation_email_subject/template/engine; edit their email templates instead (confirmation_template / invitation_template). Mustache emails are converted to Jinja by the migration.
* an existing docker-compose database volume made by PostgreSQL 15 won't open in 16. Recreate it (docker-compose down -v, then ./reset-db) or dump it first and restore it; see doc/development.md.
* the server requires Python 3.12+ and PostgreSQL 15+. Hosts on Ubuntu 22.04's packages (Python 3.10, PostgreSQL 14) must be upgraded before deploying this release.
* confirmation pages are Jinja, not Handlebars, and the payment step returns confirmationPage (rendered markdown) instead of confirmationPageTemplate. Existing events' pages must be rewritten in Jinja; until then registrants see a generic thank-you and the organizer is sent the problems.
* API clients that create reports, registration types, events or bulk emails without variables_source/engine now get 'server' variables and Jinja templates. Send 'client'/'mustache' explicitly to keep the legacy behavior.

### Features

* bulk email to registrations or campers from the v2 admin ([2f260e4](https://github.com/camphoric/camphoric/commit/2f260e45a2c1556481641a9d014aee4f5b671b4c)), closes [#654](https://github.com/camphoric/camphoric/issues/654) [#653](https://github.com/camphoric/camphoric/issues/653)
* **data:** convert Harmony reports to server variables ([d923ed8](https://github.com/camphoric/camphoric/commit/d923ed8a7103b8397a444bb837061f551ac58502))
* **data:** convert Lark, Jughandle and Family Week reports to server variables ([419d8e4](https://github.com/camphoric/camphoric/commit/419d8e45e16a64ff8fb62a86fccf0b9d2888215c))
* **email:** add group email templates with a recipient rule builder ([9660fc8](https://github.com/camphoric/camphoric/commit/9660fc8b2ef1659210f8875381c478f498662e89))
* **email:** add the email history, queue and account API ([25f8fed](https://github.com/camphoric/camphoric/commit/25f8fed83405e8bf79f0435c5bc39c3909f40a8d))
* **email:** add the email outbox with retries and per-account limits ([ac18f7f](https://github.com/camphoric/camphoric/commit/ac18f7fb27f42382baee84ce3bc3c6d398a58dad))
* **email:** default Reply-To to the sender ([d4d2bb1](https://github.com/camphoric/camphoric/commit/d4d2bb1f98f5c4e4ec3081ac9d474a2f616e5611))
* **email:** make every email a Jinja email template ([34e5a0c](https://github.com/camphoric/camphoric/commit/34e5a0ccfd07a515a9424d29843570c4ae7d066f))
* **email:** manage email accounts and show invitation delivery ([74f8a12](https://github.com/camphoric/camphoric/commit/74f8a12d248616c679be7412eba9bc9ae40fb3fb))
* **email:** one-click unsubscribe from an event's group email ([3cfa778](https://github.com/camphoric/camphoric/commit/3cfa77836295a5c3db2998c182b9e2c092ab5fe3))
* **email:** queue confirmations, problem reports and invitations ([ed7fa84](https://github.com/camphoric/camphoric/commit/ed7fa84cb7bc236b6528f148eedcd4c3099764cb))
* **email:** remove task-based bulk email in favor of group email ([4d042fd](https://github.com/camphoric/camphoric/commit/4d042fd8da098fcc0f713b9b8acfb8ba2ddaf6d3))
* **email:** review, send and follow group emails ([b575bbe](https://github.com/camphoric/camphoric/commit/b575bbee61b959f9fd1c6eac8b113abab7886b4b))
* **email:** run the task worker that delivers queued email ([4722eed](https://github.com/camphoric/camphoric/commit/4722eed5eefb55bf2a0022e15a80fe85d32d63b0))
* **email:** send group emails from templates in batches ([0d9a9d9](https://github.com/camphoric/camphoric/commit/0d9a9d969a18dc9fcc28a251fe84bb76d25ef93f))
* **email:** show the email history and queue in the admin ([571c02c](https://github.com/camphoric/camphoric/commit/571c02ca1a55b36394f1e256d655659c47ce93dc))
* Jinja confirmation and invitation emails with per-template engines ([8017677](https://github.com/camphoric/camphoric/commit/8017677bebbbe48d788ae97dc4a2a175eb2c82c8))
* Jinja emails and server-variable reports by default ([1064a5a](https://github.com/camphoric/camphoric/commit/1064a5ad4ed016b84ed55660badbdb3487e5033a))
* render the confirmation page on the server ([1e91364](https://github.com/camphoric/camphoric/commit/1e91364842f9dc52145801f900bdb2e0de573174))
* server-rendered report type with a Jinja template editor ([f332c80](https://github.com/camphoric/camphoric/commit/f332c8057e53780aee10d72cd384dea95fe7134a))
* **server:** server-side Jinja templating core ([3c0d527](https://github.com/camphoric/camphoric/commit/3c0d527524f9a1bba714080a386e5594e8e93993))
* Template Help for server-rendered Jinja templates ([462f713](https://github.com/camphoric/camphoric/commit/462f7132aa9b11f33bd43adc8e8d8660042f83e4))


### Bug Fixes

* **ansible:** flush the database only on reset tags ([256a13e](https://github.com/camphoric/camphoric/commit/256a13e810035d19ca883b6888a8a2f84f11e964))
* **ansible:** load sample data only into an empty database ([5346287](https://github.com/camphoric/camphoric/commit/5346287070fbdde7db3b702700cbe3665e6d5f64))
* **ansible:** reload sample data after a reset on Django 6 ([10072db](https://github.com/camphoric/camphoric/commit/10072db53a56afe965fae38bdc8be17f863d4ac7))


### Performance Improvements

* **email:** send an account's due email over one connection ([900ae72](https://github.com/camphoric/camphoric/commit/900ae727eec399269b7dc7e2328d5529ab73d6e3))


### Build System

* make PostgreSQL 16 the tested and assumed version ([3ee9d0a](https://github.com/camphoric/camphoric/commit/3ee9d0a7e4d5518eacea3735192c74e7eeffb92e))
* upgrade to Django 6.1 ([4f887f1](https://github.com/camphoric/camphoric/commit/4f887f1b240d8f32cb314aa6344d5c9455963b07))

## [0.6.0](https://github.com/camphoric/camphoric/compare/v0.5.0...v0.6.0) (2026-09-24)


### Features

* **client_v2:** larger text and higher-contrast descriptions ([8114304](https://github.com/camphoric/camphoric/commit/8114304d7208b0f12419a89a655285446987febe)), closes [#656](https://github.com/camphoric/camphoric/issues/656)
* **client_v2:** manage validation messages in Settings ([8b0c74c](https://github.com/camphoric/camphoric/commit/8b0c74cfd1b42b071f1505b763971367b7010c29))
* **client_v2:** readable, per-event validation messages ([04ef03a](https://github.com/camphoric/camphoric/commit/04ef03a94363e4ab346ff7b76abef7afbd73ead9))
* **data:** import per-event validation messages ([832ecb5](https://github.com/camphoric/camphoric/commit/832ecb567037c959b4d50f8246048a9a2751092c))
* **server:** store per-event validation messages ([464f594](https://github.com/camphoric/camphoric/commit/464f59446176b07529025024991677293d6fb5e3))


### Bug Fixes

* **client_v2:** focus the first field with an error after a failed submit ([323a46a](https://github.com/camphoric/camphoric/commit/323a46acac83fcb783a4ab37e8c505b600c60384))
* **harmony:** fix harmony membership text ([c069018](https://github.com/camphoric/camphoric/commit/c069018df1ab4d3677dbc53dadc1485ece2ee1b8)), closes [#655](https://github.com/camphoric/camphoric/issues/655)
* **harmony:** make lodging error messages more generic ([b1583c1](https://github.com/camphoric/camphoric/commit/b1583c11feb4faa0984d33d13c6eba4f7de36858))
* **harmony:** remove country from address ([37e9585](https://github.com/camphoric/camphoric/commit/37e9585bea81fcfcb07e7d2ed71d88b307768bb8)), closes [#657](https://github.com/camphoric/camphoric/issues/657)

## [0.5.0](https://github.com/camphoric/camphoric/compare/v0.4.1...v0.5.0) (2026-09-24)


### Features

* **client_v2:** box each camper in the registration form ([55f1075](https://github.com/camphoric/camphoric/commit/55f1075f7f82997cbddec9c50ca6132cef755860))
* **client_v2:** opt-in debug logging of registration form changes ([256353e](https://github.com/camphoric/camphoric/commit/256353e21a49d93b38ea5b78054d6a9a35e1c5cf))
* **client_v2:** review the registration on the payment step ([dbd7c10](https://github.com/camphoric/camphoric/commit/dbd7c100460ac389d4f6774fb4871fc0497bf90d))


### Bug Fixes

* **client_v2:** show labeled booleans as dropdowns and describe every widget ([725cf03](https://github.com/camphoric/camphoric/commit/725cf03f540ea04eb820746b20dda539edf1d355)), closes [#645](https://github.com/camphoric/camphoric/issues/645)
* **client_v2:** size the pay-by-check button like the PayPal buttons ([a38d0f3](https://github.com/camphoric/camphoric/commit/a38d0f36f85cfe34adbe9d3cf9ead81f48495b3e))
* **client_v2:** update ui for PayPal buttons ([959d1c5](https://github.com/camphoric/camphoric/commit/959d1c53e5d141bb96b034a60608238619f1b284))
* **data:** put uiSchema entries at their field paths ([95845ff](https://github.com/camphoric/camphoric/commit/95845ff98ebd4cdc276eff3703ef55dd87963889)), closes [#642](https://github.com/camphoric/camphoric/issues/642)
* fix harmony early bird and reg close dates ([490424e](https://github.com/camphoric/camphoric/commit/490424ed62db233308b6b647ab1d5620635c7bb0)), closes [#647](https://github.com/camphoric/camphoric/issues/647)
* **server:** let events extend the lodging field's uiSchema per field ([7b06815](https://github.com/camphoric/camphoric/commit/7b068158cf28ecc56e3856eb424b02951a473cfd))
* update campership request description ([4182e12](https://github.com/camphoric/camphoric/commit/4182e124bb450a6332fa02808aff66a74b321c2c)), closes [#644](https://github.com/camphoric/camphoric/issues/644)
* update harmony covid policy ([5709fc2](https://github.com/camphoric/camphoric/commit/5709fc2cb60d81a34b2fc90a0d9df57342c731af)), closes [#638](https://github.com/camphoric/camphoric/issues/638)
* update link to camp harmony rates ([4246321](https://github.com/camphoric/camphoric/commit/42463211dec6d416b2e7fd1c6205d7dab2b3781f)), closes [#639](https://github.com/camphoric/camphoric/issues/639)
* Update text and logic for harmony single rooms ([a6a3a15](https://github.com/camphoric/camphoric/commit/a6a3a15def091a1ec8d756d20f079ab1d9f0ebe7)), closes [#643](https://github.com/camphoric/camphoric/issues/643)

## [0.4.1](https://github.com/camphoric/camphoric/compare/v0.4.0...v0.4.1) (2026-09-23)


### Bug Fixes

* village 7 should be visible for campers ([09b8a04](https://github.com/camphoric/camphoric/commit/09b8a041d4e68a53e0d4511690f98c17b93cf3a4))

## [0.4.0](https://github.com/camphoric/camphoric/compare/v0.3.0...v0.4.0) (2026-09-23)


### Features

* **data:** refresh Camp Harmony reports and regenerate their dates on import ([fd8dd4b](https://github.com/camphoric/camphoric/commit/fd8dd4bfeeeaaec5023c54903d5fd448e88b94c2))
* publish a container image with the v2 frontend on every release ([2f9dccc](https://github.com/camphoric/camphoric/commit/2f9dcccd0444eac8cdbff6c41d37d8b310622af3))
* validate every event in data/ offline and on import in CI ([f152d27](https://github.com/camphoric/camphoric/commit/f152d273b4168508faa186be667e156410e6bcb9))


### Bug Fixes

* add harmony lodging for 2026 ([cc8325e](https://github.com/camphoric/camphoric/commit/cc8325e469ec4af6acf3eb38d3203babe25050f7)), closes [#630](https://github.com/camphoric/camphoric/issues/630)
* repair the Camp Harmony event data ([db4c769](https://github.com/camphoric/camphoric/commit/db4c76980276a3581b96ba61441fbd59ea42db30))
* update Harmony campership limits ([3bbec59](https://github.com/camphoric/camphoric/commit/3bbec59394c8c670fe0ef75d305cec8596279abd)), closes [#634](https://github.com/camphoric/camphoric/issues/634)
* update harmony pricing for 2026 ([6b051ff](https://github.com/camphoric/camphoric/commit/6b051fffb854481705b94e3af62a127c8b9a3803)), closes [#629](https://github.com/camphoric/camphoric/issues/629)

## [0.3.0](https://github.com/camphoric/camphoric/compare/v0.2.0...v0.3.0) (2026-09-20)


### Features

* add the v2 frontend as a second release asset ([1ccde4d](https://github.com/camphoric/camphoric/commit/1ccde4d6e6d9f0c18f1e1a406500c80402182396))
* Create the V2 client ([1b18385](https://github.com/camphoric/camphoric/commit/1b183859b5703bae3c72b0747b34a2792e7945e2))


### Bug Fixes

* Add updates for Camp Harmony ([1a6976e](https://github.com/camphoric/camphoric/commit/1a6976e7be3dbbb7985d821ba5592866ff32f4fe))
* build release assets for root-component releases ([5cbe061](https://github.com/camphoric/camphoric/commit/5cbe061d7294b6b2cdd634141b29516d006a523a))
* fix payment/charge amounts rendering as $0.00 ([2984be8](https://github.com/camphoric/camphoric/commit/2984be8e645b82269ac05567fbbee9766b0138a7))

## [0.2.0](https://github.com/camphoric/camphoric/compare/v0.1.0...v0.2.0) (2026-09-19)


### Features

* add versioned releases with GitHub Release assets ([bb48b3b](https://github.com/camphoric/camphoric/commit/bb48b3b208217618a6066e5a47db30655d2e5835))


### Bug Fixes

* 415 - Update harmony confirmation email ([ef0ac89](https://github.com/camphoric/camphoric/commit/ef0ac89cf5289c0b8d17986fc38e2e7cacf8e057))
* 419 - harmony preSubmit template ([2f36c1c](https://github.com/camphoric/camphoric/commit/2f36c1c53cdf17c20a40f286b133d2dc7720e0e6))
* 427 - Note required fields ([ecb3b3d](https://github.com/camphoric/camphoric/commit/ecb3b3d204db96d7b4512ad4b255305d1c36182b))
* 428 - make campership request optional ([e60afbc](https://github.com/camphoric/camphoric/commit/e60afbcc95c1d84e59bcabd717df6ee73f1d68a7))
* 431 - Membership portion of reg form ([66d425d](https://github.com/camphoric/camphoric/commit/66d425d40ae66f592af22bbfa68470281d9b3d9c))
* 432 - Add linens to camp harmony ([590bd24](https://github.com/camphoric/camphoric/commit/590bd244d4c85bd5aa29cc3adf11f9d3819a8d66))
* 434 Add text to conf message ([fa8c5c5](https://github.com/camphoric/camphoric/commit/fa8c5c54c31876f1b5183f52f18b27d35664a07a))
* 436 - change memeber to member ([c412937](https://github.com/camphoric/camphoric/commit/c4129370314c2ed444a9233676a8103d8fb37364))
* 437 - Change linen text ([a1feec8](https://github.com/camphoric/camphoric/commit/a1feec83f716d96c1f1f1cf1a2f35d6f8ad163a2))
* 439 - campership given to babies ([f659c00](https://github.com/camphoric/camphoric/commit/f659c00ebe63a2a10acee70724686a6e8c1e42a1))
* 440 - Change text in conf email ([fa6ee56](https://github.com/camphoric/camphoric/commit/fa6ee56df3069bb2faac5379bf23c9fc72414a8a))
* 502 ([119716e](https://github.com/camphoric/camphoric/commit/119716e3f2a0005b3a529cb094a5054227c777a4))
* 503 ([25433ac](https://github.com/camphoric/camphoric/commit/25433ac4552d758c8fbdf37076eaa690070b6443))
* bump minor (not major) for pre-1.0 breaking changes ([6758080](https://github.com/camphoric/camphoric/commit/6758080070a323715cb6bed2f33263c67f2abcc7))
