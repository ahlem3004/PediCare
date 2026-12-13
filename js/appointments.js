const AppointmentStore={
 get(){return JSON.parse(localStorage.getItem("pedicare_appointments")||"[]")},
 save(items){localStorage.setItem("pedicare_appointments",JSON.stringify(items))},
 slots(){return ["09:00","09:30","10:00","10:30","11:00","11:30","14:00","14:30","15:00","15:30"]},
 booked(doctorId,date){return this.get().filter(a=>a.doctorId===doctorId&&a.date===date).map(a=>a.time)},
 add(data){const all=this.get();if(all.some(a=>a.doctorId===data.doctorId&&a.date===data.date&&a.time===data.time))throw Error("Ce créneau vient d'être réservé.");data.code="PC-"+Math.random().toString(36).slice(2,8).toUpperCase();data.id=Date.now();all.push(data);this.save(all);return data}
};