export function model(T,data){
  const group=new T.Group();
  for(const [color,points] of Object.entries(data||{})){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.computeVertexNormals();
    group.add(new T.Mesh(geo,new T.MeshStandardMaterial({color:'#'+color,roughness:.58})));
  }
  return group;
}
