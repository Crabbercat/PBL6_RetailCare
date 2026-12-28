class User {
  const User(
      {required this.userId,
      required this.roleId,
      required this.username,
      required this.email,
      required this.status});
  final int userId, roleId;
  final String username, email, status;
  factory User.fromJson(Map<String, dynamic> j) => User(
      userId: j['userId'] ?? 0,
      roleId: j['roleId'] ?? 0,
      username: j['username'] ?? '',
      email: j['email'] ?? '',
      status: j['status'] ?? '');
}

class Session {
  const Session(
      {required this.user,
      required this.accessToken,
      required this.refreshToken,
      required this.expiresIn});
  final User user;
  final String accessToken, refreshToken;
  final int expiresIn;
  factory Session.fromJson(Map<String, dynamic> j) => Session(
      user: User.fromJson(j),
      accessToken: j['accessToken'] ?? '',
      refreshToken: j['refreshToken'] ?? '',
      expiresIn: j['expiresIn'] ?? 0);
  Map<String, dynamic> toJson() => {
        'userId': user.userId,
        'roleId': user.roleId,
        'username': user.username,
        'email': user.email,
        'status': user.status,
        'accessToken': accessToken,
        'refreshToken': refreshToken,
        'expiresIn': expiresIn
      };
}

class Category {
  const Category({required this.id, required this.name, this.description});
  final int id;
  final String name;
  final String? description;
  factory Category.fromJson(Map<String, dynamic> j) => Category(
      id: j['category_id'] ?? j['categoryId'] ?? 0,
      name: j['name'] ?? '',
      description: j['description']);
}

class Product {
  const Product(
      {required this.id,
      required this.name,
      required this.price,
      required this.quantity,
      this.variantId,
      this.productId,
      this.categoryId,
      this.brand,
      this.description,
      this.image,
      this.sku,
      this.oldPrice,
      this.variantName,
      this.specifications,
      this.active = true});
  final int id;
  final int? productId;
  final int? categoryId;
  final String name;
  final double? price, oldPrice;
  final int quantity;
  final int? variantId;
  final String? brand, description, image, sku, variantName, specifications;
  final bool active;
  factory Product.fromJson(Map<String, dynamic> j) => Product(
      id: j['id'] ?? j['variant_id'] ?? j['product_id'] ?? 0,
      productId: j['product_id'],
      categoryId: j['category_id'],
      name: j['name'] ?? '',
      price: _asDouble(j['price']),
      oldPrice: _asDouble(j['oldPrice']),
      quantity: _asInt(j['quantity']),
      variantId: j['variant_id'],
      brand: j['brand'],
      description: j['description'],
      image: j['image'] ?? j['image_url'],
      sku: j['sku'],
      variantName: j['variant_name'],
      specifications: j['specifications'],
      active: j['active'] ?? true);
}

double? _asDouble(Object? value) {
  if (value is num) return value.toDouble();
  return double.tryParse(value?.toString() ?? '');
}

int _asInt(Object? value) {
  if (value is num) return value.toInt();
  return int.tryParse(value?.toString() ?? '') ?? 0;
}

class CartItem {
  CartItem({required this.product, this.quantity = 1});
  final Product product;
  int quantity;
}

class Customer {
  const Customer(
      {required this.id,
      required this.userId,
      required this.name,
      required this.phone,
      required this.address,
      required this.email});
  final int id, userId;
  final String name, phone, address, email;
  factory Customer.fromJson(Map<String, dynamic> j) => Customer(
      id: j['customerId'] ?? 0,
      userId: j['userId'] ?? 0,
      name: j['fullname'] ?? '',
      phone: j['phone'] ?? '',
      address: j['address'] ?? '',
      email: j['email'] ?? '');
}

class Order {
  const Order(
      {required this.id,
      required this.customerId,
      required this.total,
      required this.status,
      required this.createdAt});
  final int id, customerId;
  final double total;
  final String status, createdAt;
  factory Order.fromJson(Map<String, dynamic> j) => Order(
      id: j['orderId'] ?? 0,
      customerId: j['customerId'] ?? 0,
      total: (j['totalAmount'] as num? ?? 0).toDouble(),
      status: j['status'] ?? '',
      createdAt: j['createdAt'] ?? '');
}

class AppNotification {
  const AppNotification(
      {required this.id,
      required this.message,
      required this.read,
      required this.createdAt});
  final int id;
  final String message, createdAt;
  final bool read;
  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
      id: j['notificationId'] ?? 0,
      message: j['message'] ?? '',
      read: j['isRead'] ?? false,
      createdAt: j['createdAt'] ?? '');
}

class ProductUnit {
  const ProductUnit(
      {required this.id,
      this.variantId,
      required this.serial,
      required this.status,
      required this.orderItemId});
  final int id, orderItemId;
  final int? variantId;
  final String serial, status;
  factory ProductUnit.fromJson(Map<String, dynamic> j) => ProductUnit(
      id: j['unitId'] ?? 0,
      variantId: j['variantId'],
      serial: j['serialNumber'] ?? '',
      status: j['status'] ?? '',
      orderItemId: j['orderItemId'] ?? 0);
}

class Warranty {
  const Warranty(
      {required this.id,
      required this.unitId,
      required this.type,
      required this.status,
      this.startDate,
      this.endDate});
  final int id, unitId;
  final String type, status;
  final String? startDate, endDate;
  factory Warranty.fromJson(Map<String, dynamic> j) => Warranty(
      id: j['warrantyId'] ?? 0,
      unitId: j['unitId'] ?? 0,
      type: j['type'] ?? '',
      status: j['status'] ?? '',
      startDate: j['startDate'],
      endDate: j['endDate']);
}
