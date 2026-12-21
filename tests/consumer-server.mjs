import { foodFixtures } from "./food-fixtures.mjs";
// Loopback only. Replace the session hook, keep the actual React screens and API handlers.
import { createServer } from "vite";
import { fixtures, event, store, forecast } from "./consumer-fixtures.mjs";
import { consumer } from "../aws/api/consumer.js";
import { accountRoute } from "../aws/api/account.js";
const deps = { ...fixtures(), ...foodFixtures };
const server = await createServer({
  server: {
    host: "127.0.0.1",
    port: Number(process.env.TEST_PORT || 5196),
    strictPort: true,
  },
  plugins: [
    {
      name: "isolated-sessions",
      enforce: "pre",
      transform(code, id) {
        if (id.endsWith("/src/useAccount.js"))
          return `
import {useState} from "react";
const api=async(path,method="GET",data)=>{
const response=await fetch("/fixture"+path,{method,headers:{"x-user":location.search.slice(1)},body:JSON.stringify(data)});
if(!response.ok)throw Error();
return response.json();
};
export function useAccount(){
 const [consent,updateConsent]=useState({ai:false,history:false,reports:false});
 const [revision,bump]=useState(0);
 return {user:{api,consent},revision,updateConsent,reset:()=>bump(x=>x+1)};
}`;
      },
      configureServer(server) {
        server.middlewares.use("/fixture", async (req, res) => {
          const url = new URL(req.url, "http://localhost");
          let body = "";
          for await (const c of req) body += c;
          const e = event(
            req.headers["x-user"],
            body ? JSON.parse(body) : undefined,
            req.method,
          );
          e.rawPath = url.pathname;
          const result =
            e.rawPath === "/weather"
              ? {
                  statusCode: 200,
                  body: JSON.stringify(
                    await forecast(
                      { pune: "Pune", delhi: "Delhi", mumbai: "Mumbai" }[
                        url.searchParams.get("city")
                      ],
                    ),
                  ),
                }
              : e.rawPath === "/consumer"
                ? await consumer(e, store, deps)
                : await accountRoute(e, deps.open, deps.env);
          res.statusCode = result.statusCode;
          res.end(result.body);
        });
      },
    },
  ],
});
await server.listen();
server.printUrls();
