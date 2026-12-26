# FirstFang verification

Use the current project feature map for commands, prerequisites, limits and cleanup. Choose the rows the requested behavior needs. Keep saves intact and use an isolated test profile where supported.

| Claim | Evidence to capture | Still open |
|---|---|---|
| Host tests pass | Run the mapped host suite on the changed source. Record the named cases and exit status. | Engine compilation and in-game behavior |
| Engine build succeeds | Match source, engine version, platform and target to the completed build and output binary. | Cooked content and packaging |
| Packaged game starts | Match the build and cooked assets to a completed package. Start that package and observe the expected scene. | The player's normal launch path if you started the binary directly |
| Literal launcher works | Use the exact player-facing entry point and normal arguments. Confirm it starts the intended package and reaches the expected screen. | Play beyond that screen |
| Real play was observed | In the identified package, perform the mapped action and witness its effect. For example, turn the camera and verify the view changes. Record the sequence and observation. | Other paths, including an ending the player never reached |

Keep build source, package inputs, launcher revision and current tip distinct. A launcher-only change may allow reuse of a build if the project permits it and all build inputs match. Recheck the new package and launcher. Later gameplay changes need fresh proof on the changed build. Missing completion evidence leaves a job unverified. Label simulated events separately from witnessed play.
