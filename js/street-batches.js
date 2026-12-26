export function batchBuildingDetails(T,parent,buildings){
  const batches=new Map(),matrix=new T.Matrix4();
  for(const {base,roof,canopy,panes} of buildings){
    const changing=new Set(panes);
    const add=(root,object,local)=>{
      if(changing.has(object))return;
      if(object.isMesh&&!object.material.transparent){
        const key=[object.geometry.id,object.material.id,+object.castShadow,+object.receiveShadow].join(':');
        if(!batches.has(key))batches.set(key,[]);
        batches.get(key).push({root,object,local});
      }
      for(const child of object.children){
        child.updateMatrix();
        add(root,child,local.clone().multiply(child.matrix));
      }
    };
    for(const root of [base,roof,canopy]){
      if(!root)continue;
      for(const child of root.children){
        child.updateMatrix();
        add(root,child,child.matrix.clone());
      }
    }
  }
  const draw=[];
  for(const entries of batches.values()){
    if(entries.length<3)continue;
    const {object}=entries[0];
    const batch=new T.InstancedMesh(object.geometry,object.material,entries.length);
    batch.castShadow=object.castShadow;
    batch.receiveShadow=object.receiveShadow;
    batch.frustumCulled=false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for(const entry of entries)entry.object.layers.mask=0;
    parent.add(batch);
    draw.push({batch,entries});
  }
  return ()=>{
    for(const {batch,entries} of draw){
      let count=0;
      for(const {root,local} of entries){
        if(!root.visible)continue;
        batch.setMatrixAt(count++,matrix.multiplyMatrices(root.matrix,local));
      }
      batch.count=count;
      batch.instanceMatrix.needsUpdate=true;
    }
  };
}
