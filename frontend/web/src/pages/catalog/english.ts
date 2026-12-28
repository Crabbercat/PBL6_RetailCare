export const categoriesEnglish: Record<string, string> = {
  'điện thoại':'Phones', 'laptop':'Laptops', 'máy tính bảng':'Tablets', 'tai nghe':'Headphones',
  'loa':'Speakers', 'màn hình':'Monitors', 'đồng hồ thông minh':'Smartwatches', 'tivi':'TVs',
  'máy ảnh':'Cameras', 'máy in':'Printers', 'micro':'Microphones', 'linh kiện pc':'PC Components',
  'pc để bàn':'Desktop PCs', 'máy chơi game':'Game Consoles', 'flycam':'Drones',
  'camera hành trình':'Action Cameras', 'chuột':'Mice', 'robot hút bụi':'Robot Vacuums',
  'camera an ninh':'Security Cameras', 'sạc dự phòng':'Power Banks', 'ống kính máy ảnh':'Camera Lenses',
  'tay cầm chơi game':'Game Controllers', 'giá treo màn hình':'Monitor Mounts', 'máy in ảnh':'Photo Printers',
};

const phrases: Record<string,string> = {
  'dây da':'Leather Strap', 'dây titanium':'Titanium Band', 'dây nylon':'Nylon Strap', 'dây':'Strap',
  'sạc có dây':'Wired Charging', 'sạc không dây':'Wireless Charging', 'sạc':'Charger',
  'trong nhà':'Indoor', 'tích hợp 2 cáp':'with Two Built-in Cables', 'giám sát':'Surveillance',
  'cỡ trung':'Medium', 'chụp tai':'Over-Ear', 'thể thao':'Sport', 'thông minh':'Smart',
  'bộ kit':'Kit', 'có dây':'Wired', 'đã kích hoạt bảo hành':'Warranty Activated',
  'chống ồn chủ động':'Active Noise Cancelling', 'viền titanium':'Titanium Case',
  'giá treo màn hình máy tính':'Monitor Mount', 'dây thép':'Steel Band', 'phiên bản':'Edition',
  'tai nghe bluetooth chụp tai':'Over-Ear Bluetooth Headphones', 'tai nghe bluetooth':'Bluetooth Headphones',
  'chuột không dây':'Wireless Mouse', 'loa bluetooth':'Bluetooth Speaker', 'micro không dây':'Wireless Microphone',
  'đồng hồ thông minh':'Smartwatch', 'robot hút bụi lau nhà':'Robot Vacuum and Mop',
  'robot hút bụi':'Robot Vacuum', 'pin sạc dự phòng':'Power Bank', 'sạc dự phòng':'Power Bank',
  'máy ảnh kỹ thuật số':'Digital Camera', 'máy ảnh':'Camera', 'máy in ảnh lấy liền':'Instant Photo Printer',
  'máy in ảnh':'Photo Printer', 'máy in':'Printer', 'chụp ảnh lấy liền':'Instant Camera',
  'kèm ống kính':'with Lens', 'ống kính':'Lens', 'kèm màn hình':'with Monitor',
  'giá treo màn hình':'Monitor Mount', 'màn hình di động':'Portable Monitor', 'màn hình văn phòng':'Office Monitor',
  'màn hình gaming':'Gaming Monitor', 'màn hình':'Monitor', 'tai nghe':'Headphones', 'loa':'Speaker',
  'máy cầm tay chơi game':'Handheld Console', 'máy chơi game':'Game Console', 'tay cầm chơi game':'Game Controller',
  'tay cầm':'Controller', 'không dây':'Wireless', 'chuột':'Mouse', 'camera hành trình':'Action Camera',
  'camera giám sát':'Security Camera', 'flycam':'Drone', 'dân dụng':'Consumer', 'quay quét':'Pan and Tilt',
  '360 độ':'360°', 'tivi':'TV', 'đồ hoạ':'Graphics', 'văn phòng':'Office', 'tích hợp cáp':'with Built-in Cable',
  'phiên bản cắm điện':'Plug-in Edition', 'bản ổ đĩa':'Disc Edition', 'bộ kit chuyên du lịch':'Travel Kit',
  'bộ kit vlog du lịch':'Travel Vlog Kit', 'đa chức năng':'Multifunction', 'chống ồn':'Noise Cancelling',
  'cũ trầy xước':'Used – Scratched', 'cũ xước cấn':'Used – Scratches and Dents', 'cũ đẹp':'Used – Excellent Condition',
  'đổi bảo hành':'Warranty Replacement', 'đã kích hoạt':'Activated', 'cũ':'Used', 'viền nhôm':'Aluminum Case',
  'viền thép':'Steel Case', 'viền titan':'Titanium Case', 'dây cao su':'Rubber Strap', 'cao su':'Rubber',
  'dây vải':'Fabric Strap', 'cỡ lớn':'Large', 'cỡ nhỏ':'Small', 'xám':'Gray', 'kèm':'with', 'màu':'Color',
};
const pattern = new RegExp('(?<![\\p{L}])(' + Object.keys(phrases).sort((a,b) => b.length-a.length).join('|') + ')(?![\\p{L}])', 'giu');
export function englishName(name: string) {
  return name.replace(pattern, match => phrases[match.toLowerCase()]);
}
