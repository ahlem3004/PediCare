const SecretaryStore={
 get(){return JSON.parse(localStorage.getItem("pedicare_secretaries")||"[]")},
 save(v){localStorage.setItem("pedicare_secretaries",JSON.stringify(v))},
 create(data){const all=this.get();all.push({...data,id:Date.now()});this.save(all);return all[all.length-1]},
 remove(id){this.save(this.get().filter(s=>String(s.id)!==String(id)))}
};