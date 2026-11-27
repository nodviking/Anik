// Asks macOS for Touch ID (or the login password as the system fallback) through LocalAuthentication.
// Exit code 0: the officer authenticated. 1: declined or failed. 2: no biometrics on this Mac.
import Foundation
import LocalAuthentication

let ctx = LAContext()
var err: NSError?
guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) else { exit(2) }
let sem = DispatchSemaphore(value: 0)
var ok = false
ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "unlock TRINETRA") { success, _ in ok = success; sem.signal() }
sem.wait()
exit(ok ? 0 : 1)
