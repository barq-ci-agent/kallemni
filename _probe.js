const set=(id,v)=>{const e=document.getElementById(id); e.value=v; e.dispatchEvent(new Event('input',{bubbles:true}));};
document.getElementById('auth-toggle').click();
set('auth-email','ahmed.demo@kallemni.app');
set('auth-pass','kallemni123');
set('auth-name','أحمد');
document.getElementById('auth-go').click();
await new Promise(r=>setTimeout(r,9000));
return document.body.innerText.slice(0,300);
