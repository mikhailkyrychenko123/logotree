function makeLargerProductTiles(mapping) {
  const {width, height, cells, products} = mapping;
  const columns = Math.max(1, Math.round(width / 1.15));
  const rows = Math.max(1, Math.round(height / 1.15));
  if (columns === width && rows === height) return mapping;

  const groups = new Map();
  const existingProducts = new Set();
  for (const [offset, product] of cells) {
    if (!products[product] || !Number.isInteger(offset) || offset < 0 || offset >= width * height) continue;
    existingProducts.add(product);
    const x = offset % width, y = Math.floor(offset / width);
    const column = Math.floor(x * columns / width), row = Math.floor(y * rows / height);
    const slot = row * columns + column;
    const centerX = (column + .5) * width / columns;
    const centerY = (row + .5) * height / rows;
    const distance = (x + .5 - centerX) ** 2 + (y + .5 - centerY) ** 2;
    const group = groups.get(slot);
    if (!group) {
      groups.set(slot, {count: 1, distance, offset, product});
    } else {
      group.count++;
      if (distance < group.distance) Object.assign(group, {distance, offset, product});
    }
  }

  const originalColors = Nn(mapping.tileTintColors || '');
  const originalAlpha = Nn(mapping.tileTintAlpha || '');
  const colors = new Uint8Array(columns * rows * 3);
  const alpha = new Uint8Array(columns * rows);
  const reducedCells = [], reducedProducts = [], productIndices = new Map();
  for (const [slot, group] of groups) {
    const column = slot % columns, row = Math.floor(slot / columns);
    const spanX = Math.ceil((column + 1) * width / columns) - Math.ceil(column * width / columns);
    const spanY = Math.ceil((row + 1) * height / rows) - Math.ceil(row * height / rows);
    if (group.count * 2 < spanX * spanY) continue;
    let index = productIndices.get(group.product);
    if (index === undefined) {
      index = reducedProducts.length;
      productIndices.set(group.product, index);
      reducedProducts.push(products[group.product]);
    }
    reducedCells.push([slot, index]);
    if (originalAlpha.length > group.offset && originalColors.length >= group.offset * 3 + 3) {
      colors.set(originalColors.subarray(group.offset * 3, group.offset * 3 + 3), slot * 3);
      alpha[slot] = originalAlpha[group.offset];
    }
  }
  if (!reducedCells.length || reducedCells.length >= cells.length) return mapping;
  return {
    ...mapping,
    width: columns,
    height: rows,
    cells: reducedCells,
    products: reducedProducts,
    galleryProducts: [...existingProducts].map(index => products[index]),
    tileTintColors: colors,
    tileTintAlpha: alpha
  };
}
