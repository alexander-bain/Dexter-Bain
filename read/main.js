import {opening,bonus} from "./story.js?v=6";
import {reader} from "./reader.js?v=13";
import {requireAccount} from "./account.js?v=1";

function startReader(){
  requireAccount(cloud=>reader(opening,bonus,{
    flag:document.querySelector("#bookmark svg").outerHTML,
    close:'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg>'
  },cloud));
}
const root=document.documentElement;
if(root.classList.contains("personal-access-locked")){
  const waitForAccess=new MutationObserver(()=>{
    if(!root.classList.contains("personal-access-locked")){
      waitForAccess.disconnect();
      startReader();
    }
  });
  waitForAccess.observe(root,{attributeFilter:["class"]});
}else startReader();
