// Local operator option only. Keep all provider and mutation traffic on
// its original route. A retry is still authenticated by the same gh CLI.
export function githubReadRetry(env:NodeJS.ProcessEnv){
  if(process.env.TONGXU_RETRY_GITHUB_DIRECT!=='1'||!env.HTTPS_PROXY||
     !/^socks5h?:[/][/]127[.]0[.]0[.]1:[1-9][0-9]{0,4}$/.test(env.HTTPS_PROXY)||
     env.https_proxy&&env.https_proxy!==env.HTTPS_PROXY)return undefined;
  const bypass=[env.NO_PROXY,env.no_proxy,'api.github.com'].filter(Boolean).join(',');
  return {...env,NO_PROXY:bypass,no_proxy:bypass};
}
