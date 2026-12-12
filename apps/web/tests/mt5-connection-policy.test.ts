import {describe,expect,it} from "vitest";
import {nextMt5AttemptAt,parallelPair,profileForServer} from "../src/lib/mt5-connection-policy";
import {provisioningRetryMs} from "../src/lib/mt5-identity";
describe("MT5 connection optimization",()=>{
  it("checks readiness quickly but respects provider cooldown",()=>{
    expect(nextMt5AttemptAt({lastAttempt:1000,lastSuccess:0,retryAt:0,verified:false})).toBe(11000);
    expect(nextMt5AttemptAt({lastAttempt:1000,lastSuccess:0,retryAt:61000,verified:false})).toBe(61000);
    expect(nextMt5AttemptAt({lastAttempt:1000,lastSuccess:2000,retryAt:0,verified:true})).toBe(302000);
    expect(provisioningRetryMs("600")).toBe(600000);
  });
  it("selects only exact preconfigured server profiles",()=>{
    const profile="f9ce1f12-e720-4b9a-9477-c2d4cb25f076";
    const config=JSON.stringify({"Exness-MT5Real7":profile});
    expect(profileForServer("exness-mt5real7",config)).toBe(profile);
    expect(profileForServer("Exness-MT5Real8",config)).toBeUndefined();
    expect(()=>profileForServer("Exness-MT5Real7",'{"Exness-MT5Real7":"invalid"}')).toThrow();
  });
  it("waits for both parallel tasks to settle before releasing the lock",async()=>{
    let finish!:()=>void;
    const slow=new Promise<string>(resolve=>{finish=()=>resolve("done")});
    let caught=false;
    const result=parallelPair(Promise.reject(new Error("rate limited")),slow).catch(()=>{caught=true});
    await Promise.resolve();
    expect(caught).toBe(false);
    finish();
    await result;
    expect(caught).toBe(true);
    await expect(parallelPair(Promise.resolve(1),Promise.resolve("b"))).resolves.toEqual([1,"b"]);
  });
});
