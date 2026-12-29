# Changelog

All notable changes to this project are documented here, generated automatically from the [Conventional Commits](https://www.conventionalcommits.org/) by [semantic-release](https://github.com/semantic-release/semantic-release).

## [1.9.14](https://github.com/maxgfr/ultraguard/compare/v1.9.13...v1.9.14) (2026-12-29)

### Bug Fixes

* **engine:** update shared engines and maintenance tool ([0cce771](https://github.com/maxgfr/ultraguard/commit/0cce771dea4b4374bf3e2bfb495a92fe264b3f03))

## [1.9.13](https://github.com/maxgfr/ultraguard/compare/v1.9.12...v1.9.13) (2026-12-24)

### Bug Fixes

* **engine:** update shared engines and maintenance tool ([1ef05e7](https://github.com/maxgfr/ultraguard/commit/1ef05e74220f8611f19eeba75afe00b6eaa90e92))

## [1.9.12](https://github.com/maxgfr/ultraguard/compare/v1.9.11...v1.9.12) (2026-12-24)

### Bug Fixes

* **agents:** keep every suspicious hook of one event ([c9285a4](https://github.com/maxgfr/ultraguard/commit/c9285a4cee48e5dc4b94daf2bbff17cc4ca7c7e4))
* **agents:** match the package npx -p and uvx --from install ([b5499ac](https://github.com/maxgfr/ultraguard/commit/b5499acaaa1727708614046e9b901a3b38966a0e))
* **agents:** read the version uvx pins with @ or after extras ([41d6114](https://github.com/maxgfr/ultraguard/commit/41d6114621fb8242877fb1aa1a61449cae235493))
* **deps:** name the Python environments that could not be read ([d1af0a5](https://github.com/maxgfr/ultraguard/commit/d1af0a520361a76dfb29202cbbe8958065740bc6))
* **deps:** never recommend an upgrade already known to be malicious ([f080441](https://github.com/maxgfr/ultraguard/commit/f080441a373d6d1ddfbe6d0e4515adc1d3cd94f4))
* **deps:** read "===" pins and the other names of a requirements file ([05281d5](https://github.com/maxgfr/ultraguard/commit/05281d52fdc3d98c44eb768cd5107b9ac943b702))
* **engine:** update shared engines and maintenance tool ([5dd144f](https://github.com/maxgfr/ultraguard/commit/5dd144f8185294ebd3e751eb9d8d569b5734399b))
* **fix:** do not say an upgrade closes an advisory no version fixes ([a0d106c](https://github.com/maxgfr/ultraguard/commit/a0d106c0e340a54b3b1e8e454f8e8561714a2502))
* **fixes:** do not downgrade a direct dependency for an old nested copy ([1c28ebd](https://github.com/maxgfr/ultraguard/commit/1c28ebd0c34c90eda76b0c3ca9eeab18789201a9))
* **fix:** pin only the requirement that is named ([05ef2a9](https://github.com/maxgfr/ultraguard/commit/05ef2a9333d51cb7fb304e69eff5dff5e3d1895e))
* **fix:** report an advisory without a CVE that the upgrade leaves open ([db4a314](https://github.com/maxgfr/ultraguard/commit/db4a314bb2ff818fdf594d97c6af65b8e480d706))
* **ioc:** end a campaign window at the time it gives ([676d0f0](https://github.com/maxgfr/ultraguard/commit/676d0f0df0eae3346669879fda79461bbeb7db19))
* read a relative --state from the folder it is given in ([d3ccfb5](https://github.com/maxgfr/ultraguard/commit/d3ccfb530edbd3b5b59058beb663f4f162783b61))
* **run:** do not read clean after a re-scan that was interrupted ([7859d21](https://github.com/maxgfr/ultraguard/commit/7859d211a42496b42dd8bf4430b114b8f0955125))
* **watch:** keep the sources of a run whose alert could not be sent ([2b53a32](https://github.com/maxgfr/ultraguard/commit/2b53a325697d26316fe59e3e2bf46bc956df9e90))
* **watch:** keep what another run recorded in the same state folder ([59e4950](https://github.com/maxgfr/ultraguard/commit/59e4950493a9173e94048a06b6febeb66c469f73))

## [1.9.11](https://github.com/maxgfr/ultraguard/compare/v1.9.10...v1.9.11) (2026-12-24)

### Bug Fixes

* **fix:** upgrade to a version with no known vulnerability ([6318235](https://github.com/maxgfr/ultraguard/commit/631823591e2fc83feb6c663b7455622acf601f1e))
* **host:** do not flag a git rewrite to an SSH alias of the same forge ([1739f5e](https://github.com/maxgfr/ultraguard/commit/1739f5e323b58c4bc88f641bb5d45bee428de92e))

## [1.9.10](https://github.com/maxgfr/ultraguard/compare/v1.9.9...v1.9.10) (2026-12-23)

### Bug Fixes

* **deps:** report an installed package whose folder cannot be read ([b80d853](https://github.com/maxgfr/ultraguard/commit/b80d853ed6e93babbab5d2758eee5cbc4273e016))

## [1.9.9](https://github.com/maxgfr/ultraguard/compare/v1.9.8...v1.9.9) (2026-12-23)

### Bug Fixes

* **engine:** update shared engines and maintenance tool ([6703617](https://github.com/maxgfr/ultraguard/commit/6703617da2c916f744d3cdbd86800e889e1efaa6))

## [1.9.8](https://github.com/maxgfr/ultraguard/compare/v1.9.7...v1.9.8) (2026-12-23)

### Bug Fixes

* **engine:** update shared engines and maintenance tool ([13a4ea2](https://github.com/maxgfr/ultraguard/commit/13a4ea267c0f5c0de1ac0e54159b9e54697fab0b))

## [1.9.7](https://github.com/maxgfr/ultraguard/compare/v1.9.6...v1.9.7) (2026-12-22)

### Bug Fixes

* give a verdict only on what was checked, and mask what commands printed ([013cee1](https://github.com/maxgfr/ultraguard/commit/013cee10063789d9b8e151caefcfa84c2ec55482))
* **scan:** find a compromised package wherever it is, and delete only our own files ([2d8b834](https://github.com/maxgfr/ultraguard/commit/2d8b834138c0ffd89abc0ab20fceaa1f0aebd761))

## [1.9.6](https://github.com/maxgfr/ultraguard/compare/v1.9.5...v1.9.6) (2026-12-22)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([044c00e](https://github.com/maxgfr/ultraguard/commit/044c00e5c9d7d97b558541452132c49c9a9c673e))

## [1.9.5](https://github.com/maxgfr/ultraguard/compare/v1.9.4...v1.9.5) (2026-12-22)


### Bug Fixes

* **fix:** quote paths in the commands it prints ([048c158](https://github.com/maxgfr/ultraguard/commit/048c158e8ec64c1b6721b4a40195bab30022929e))
* **report:** never advise revoking a token before the machine is disinfected ([7471e90](https://github.com/maxgfr/ultraguard/commit/7471e907595b88c0927d3610bc60c832eeab3a5c)), closes [#token-monitor](https://github.com/maxgfr/ultraguard/issues/token-monitor)
* **scan:** report what could not be checked instead of CLEAN ([4d9918f](https://github.com/maxgfr/ultraguard/commit/4d9918f8601ee9503d1045fd4565aaa38e998f5c))

## [1.9.4](https://github.com/maxgfr/ultraguard/compare/v1.9.3...v1.9.4) (2026-12-21)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([1964fcd](https://github.com/maxgfr/ultraguard/commit/1964fcd07831e1f089dcc8825e008c22fd14e13b))

## [1.9.3](https://github.com/maxgfr/ultraguard/compare/v1.9.2...v1.9.3) (2026-12-19)


### Bug Fixes

* make the skill description compatible with Codex validation ([6591a32](https://github.com/maxgfr/ultraguard/commit/6591a324cb84ebd037e7be189696f437e2b2196c))

## [1.9.2](https://github.com/maxgfr/ultraguard/compare/v1.9.1...v1.9.2) (2026-12-15)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([20ad3bb](https://github.com/maxgfr/ultraguard/commit/20ad3bbda9bfcf34cef17db217965b540bbe1898))

## [1.9.1](https://github.com/maxgfr/ultraguard/compare/v1.9.0...v1.9.1) (2026-12-07)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([ea52879](https://github.com/maxgfr/ultraguard/commit/ea528794981714fc45e29ea75fe1b0a5a4a04c2d))

# [1.9.0](https://github.com/maxgfr/ultraguard/compare/v1.8.6...v1.9.0) (2026-12-07)


### Features

* strengthen private host audits and security posture checks ([e6d0955](https://github.com/maxgfr/ultraguard/commit/e6d0955e183f062f60c52faf64807ee628d6562e))

## [1.8.6](https://github.com/maxgfr/ultraguard/compare/v1.8.5...v1.8.6) (2026-12-07)


### Bug Fixes

* **engine:** repin shared engine and stabilize dated dependency tests ([c818af0](https://github.com/maxgfr/ultraguard/commit/c818af0d5ebb68db9f41cad43bb471c6916a8d6c))
* **engine:** update shared engine and align deterministic tests ([ae0e698](https://github.com/maxgfr/ultraguard/commit/ae0e698a2c3c4df01305e479d5b5a3edc7252469))

## [1.8.5](https://github.com/maxgfr/ultraguard/compare/v1.8.4...v1.8.5) (2026-12-03)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([2bf9ec6](https://github.com/maxgfr/ultraguard/commit/2bf9ec6ea4d5ae69ca4ace978f6a3797bfe5f04a))

## [1.8.4](https://github.com/maxgfr/ultraguard/compare/v1.8.3...v1.8.4) (2026-12-02)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([272759a](https://github.com/maxgfr/ultraguard/commit/272759ad6c73d78a39fceb859cf63ca3745521b9))

## [1.8.3](https://github.com/maxgfr/ultraguard/compare/v1.8.2...v1.8.3) (2026-11-30)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([368b004](https://github.com/maxgfr/ultraguard/commit/368b0045ad02f92573a84098b4acce7b00b80b5b))

## [1.8.2](https://github.com/maxgfr/ultraguard/compare/v1.8.1...v1.8.2) (2026-11-27)


### Bug Fixes

* **engine:** update shared engines and maintenance tool ([2aae6bb](https://github.com/maxgfr/ultraguard/commit/2aae6bbf700498b9d55dab68c95c04d05b6d26fb))

## [1.8.1](https://github.com/maxgfr/ultraguard/compare/v1.8.0...v1.8.1) (2026-11-21)


### Bug Fixes

* add the engine:prepare and engine:gate scripts the repin workflow runs ([#19](https://github.com/maxgfr/ultraguard/issues/19)) ([291d36f](https://github.com/maxgfr/ultraguard/commit/291d36fdb0c06e90fa6d5304f502dddf77cc4677))

# [1.8.0](https://github.com/maxgfr/ultraguard/compare/v1.7.1...v1.8.0) (2026-11-13)


### Features

* **deps:** use package-checker 1.17.0 optimally, fair disk walk, test fixtures apart ([#14](https://github.com/maxgfr/ultraguard/issues/14)) ([09eb50d](https://github.com/maxgfr/ultraguard/commit/09eb50d0708cd18aa68a74a4e09c4bfc92bfe229))

## [1.7.1](https://github.com/maxgfr/ultraguard/compare/v1.7.0...v1.7.1) (2026-11-13)


### Bug Fixes

* **skill:** keep the description a plain YAML scalar so the skill installs ([#12](https://github.com/maxgfr/ultraguard/issues/12)) ([4739d0b](https://github.com/maxgfr/ultraguard/commit/4739d0b966a8913dbbcc706c82181f80e4b02f4a))

# [1.7.0](https://github.com/maxgfr/ultraguard/compare/v1.6.0...v1.7.0) (2026-11-13)


### Features

* machine malware news, XProtect, ranked vulnerabilities and fixes ([#11](https://github.com/maxgfr/ultraguard/issues/11)) ([884d138](https://github.com/maxgfr/ultraguard/commit/884d138adc5d7937ce24063b45aa993c1dab62d2))

# [1.6.0](https://github.com/maxgfr/ultraguard/compare/v1.5.0...v1.6.0) (2026-11-13)


### Features

* audit fixes: no false CLEAN, wider coverage, less noise ([#10](https://github.com/maxgfr/ultraguard/issues/10)) ([7e34c35](https://github.com/maxgfr/ultraguard/commit/7e34c357f0ce366821ec34198bf0ac2e2be3fcfc))

# [1.5.0](https://github.com/maxgfr/ultraguard/compare/v1.4.0...v1.5.0) (2026-11-12)


### Bug Fixes

* **antivirus:** name the targets ClamAV cannot read, scan each file once ([d39c48f](https://github.com/maxgfr/ultraguard/commit/d39c48ffdc56304aed74b192f76ff02737564756))


### Features

* **rules:** keep ClamAV signatures and YARA-Forge rules current ([cb8db63](https://github.com/maxgfr/ultraguard/commit/cb8db635ff2bec1335969bd05ee9fb2b97880192))

# [1.4.0](https://github.com/maxgfr/ultraguard/compare/v1.3.1...v1.4.0) (2026-11-12)


### Bug Fixes

* fifteen defects found by a code review, each with a regression test ([761e310](https://github.com/maxgfr/ultraguard/commit/761e310d076ca0234f7e33392948c81f57e81d5f))
* login items gap names what it takes to read them ([b5eed97](https://github.com/maxgfr/ultraguard/commit/b5eed97c7026759f37556e7083d33553fb314623))
* test file names for control characters without a control-character regex ([29ccecf](https://github.com/maxgfr/ultraguard/commit/29ccecf42a6bfa0741dd39e02ca9f9a078733064))


### Features

* AI agent configs, git hooks, npm cache, activity log, stricter check ([3762bba](https://github.com/maxgfr/ultraguard/commit/3762bba867e95946e92d21362a65e5436a5e510a))
* community YARA rules (YARA-Forge), ClamAV PUA, and an OSV fix ([c4b78b6](https://github.com/maxgfr/ultraguard/commit/c4b78b61a5125108219fa4ba771109d392a8b296))
* deps advisories through the vendored package-checker.sh ([318225e](https://github.com/maxgfr/ultraguard/commit/318225e747677f77976f5537fe9bb6adec1af018))

## [1.3.1](https://github.com/maxgfr/ultraguard/compare/v1.3.0...v1.3.1) (2026-11-12)


### Bug Fixes

* doctor checks the key scopes the account scan needs ([#7](https://github.com/maxgfr/ultraguard/issues/7)) ([fb5d65d](https://github.com/maxgfr/ultraguard/commit/fb5d65d79300611bd25dac210125de296d4e3a05))

# [1.3.0](https://github.com/maxgfr/ultraguard/compare/v1.2.0...v1.3.0) (2026-11-12)


### Features

* ClamAV and YARA passes, and tell probes from payloads ([#6](https://github.com/maxgfr/ultraguard/issues/6)) ([6e31160](https://github.com/maxgfr/ultraguard/commit/6e31160a41d9eda7598ed7d8f44cc8c2571cee14))

# [1.2.0](https://github.com/maxgfr/ultraguard/compare/v1.1.1...v1.2.0) (2026-11-12)


### Features

* analyse the machine beyond the IOCs ([#5](https://github.com/maxgfr/ultraguard/issues/5)) ([8dc66c0](https://github.com/maxgfr/ultraguard/commit/8dc66c09e43fe22a7676ccd6b312f744c2fd2be7))

## [1.1.1](https://github.com/maxgfr/ultraguard/compare/v1.1.0...v1.1.1) (2026-11-12)


### Bug Fixes

* per-campaign windows, quieter noise and clearer docs from cold-start runs ([#4](https://github.com/maxgfr/ultraguard/issues/4)) ([0122597](https://github.com/maxgfr/ultraguard/commit/01225971b28f9e146a4081d832b279d0df8f327d))

# [1.1.0](https://github.com/maxgfr/ultraguard/compare/v1.0.0...v1.1.0) (2026-11-12)


### Features

* keyless web search through the webindex engine ([#3](https://github.com/maxgfr/ultraguard/issues/3)) ([501e4fd](https://github.com/maxgfr/ultraguard/commit/501e4fd6ab65b394b133faa0307b580fd5cd481a))

# 1.0.0 (2026-11-12)


### Features

* ultraguard, an AI antivirus agent skill ([f958619](https://github.com/maxgfr/ultraguard/commit/f958619cb9ee6ef59c5a6bf7b440dd3a80d5341b))
