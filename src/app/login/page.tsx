"use client";
import { useState } from "react";
export default function Login() {
 const [challenge,setChallenge]=useState(false),[error,setError]=useState("");
 async function submit(e:React.FormEvent<HTMLFormElement>) {
  e.preventDefault(); const f=new FormData(e.currentTarget);
  const body=challenge?{code:f.get("code")}:{email:f.get("email"),password:f.get("password")};
  const r=await fetch("/api/session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  if(!r.ok) {setError("Sign-in failed. Please try again.");setChallenge(false);return;}
  setError(""); if(challenge) window.location.replace(new URL("/",window.location.origin).href); else setChallenge(true);
 }
 return <main className="min-h-screen flex items-center justify-center"><form onSubmit={submit} className="card p-8 space-y-4 w-96"><h1 className="text-xl font-semibold">BallotWatch sign in</h1>{challenge?<label>Authenticator or recovery code<input className="border p-2 w-full" name="code" required autoComplete="one-time-code"/></label>:<><label>Email<input className="border p-2 w-full" name="email" type="email" required autoComplete="username"/></label><label>Password<input className="border p-2 w-full" name="password" type="password" required autoComplete="current-password"/></label></>}<p role="alert">{error}</p><button className="btn btn-primary">{challenge?"Verify":"Continue"}</button></form></main>;
}


