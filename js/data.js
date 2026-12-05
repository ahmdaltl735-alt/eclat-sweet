/* البيانات الافتراضية للمتجر — تُستخدم إذا تعذّر تحميل products.json */
window.DEFAULT_CATALOG = {
  updatedAt: 1765000000000,
  store: {
    name: "مطعم الذوق",
    tagline: "أطباق طازجة تُحضَّر بمحبة، اطلب الآن ويوصلك طلبك عبر واتساب.",
    whatsapp: "970597828032",
    currency: "₪",
    deliveryFee: 5,
    hours: "يومياً من 10 صباحاً حتى 11 مساءً",
    note: "الأسعار شاملة الضريبة · رسوم التوصيل تُضاف عند اختيار التوصيل"
  },
  products: [
    {
      id: "p_coffee",
      name: "قهوة عربية",
      description: "قهوة بالهيل والزعفران، تُقدَّم مع حبة تمر.",
      price: 12,
      category: "مشروبات",
      image: "images/coffee.svg",
      available: true
    },
    {
      id: "p_tea",
      name: "شاي بالنعناع",
      description: "شاي أحمر طازج مع نعناع بلدي.",
      price: 8,
      category: "مشروبات",
      image: "images/tea.svg",
      available: true
    },
    {
      id: "p_juice",
      name: "عصير برتقال طازج",
      description: "برتقال يُعصر لحظة الطلب، بدون سكر مضاف.",
      price: 15,
      category: "مشروبات",
      image: "images/juice.svg",
      available: true
    },
    {
      id: "p_water",
      name: "مياه معدنية",
      description: "قارورة 500 مل مبرَّدة.",
      price: 3,
      category: "مشروبات",
      image: "images/water.svg",
      available: true
    },
    {
      id: "p_sandwich",
      name: "ساندويش دجاج مشوي",
      description: "خبز صاج، دجاج مشوي، خضار طازجة وصوص خاص.",
      price: 25,
      category: "الأكل",
      image: "images/sandwich.svg",
      available: true
    },
    {
      id: "p_burger",
      name: "برجر لحم بلدي",
      description: "لحم بلدي، جبنة شيدر، بصل مكرمل وصوص البيت.",
      price: 32,
      category: "الأكل",
      image: "images/burger.svg",
      available: true
    },
    {
      id: "p_pizza",
      name: "بيتزا مارغريتا",
      description: "صلصة طماطم، موزاريلا وريحان طازج.",
      price: 30,
      category: "الأكل",
      image: "images/pizza.svg",
      available: true
    },
    {
      id: "p_cake",
      name: "كيك شوكولاتة",
      description: "قطعة كيك غنية بصوص الشوكولاتة الداكنة.",
      price: 18,
      category: "حلويات",
      image: "images/cake.svg",
      available: true
    },
    {
      id: "p_kunafa",
      name: "كنافة نابلسية",
      description: "كنافة طازجة بالجبنة والقطر مع فستق حلبي.",
      price: 22,
      category: "حلويات",
      image: "images/kunafa.svg",
      available: true
    }
  ]
};
