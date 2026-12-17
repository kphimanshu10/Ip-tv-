class Channel {
  final String id;
  final String tvgId;
  final int channelNumber;
  final int autoChannelNumber;
  final String name;
  final String logoUrl;
  final String streamUrl;
  final List<String> alternateStreams;
  final String category;
  final List<String> languages;
  final bool isVerifiedHindi;
  final bool isFavourite;
  final bool isLocked;

  Channel({
    required this.id,
    required this.tvgId,
    required this.channelNumber,
    required this.autoChannelNumber,
    required this.name,
    required this.logoUrl,
    required this.streamUrl,
    this.alternateStreams = const [],
    required this.category,
    this.languages = const ['hin'],
    this.isVerifiedHindi = true,
    this.isFavourite = false,
    this.isLocked = false,
  });

  String get formattedNumber => channelNumber.toString().padLeft(3, '0');

  Map<String, dynamic> toJson() => {
        'id': id,
        'tvgId': tvgId,
        'channelNumber': channelNumber,
        'autoChannelNumber': autoChannelNumber,
        'name': name,
        'logoUrl': logoUrl,
        'streamUrl': streamUrl,
        'alternateStreams': alternateStreams,
        'category': category,
        'languages': languages,
        'isVerifiedHindi': isVerifiedHindi,
        'isFavourite': isFavourite,
        'isLocked': isLocked,
      };

  factory Channel.fromJson(Map<String, dynamic> json) => Channel(
        id: json['id'] as String? ?? '',
        tvgId: json['tvgId'] as String? ?? '',
        channelNumber: (json['channelNumber'] as num?)?.toInt() ?? 101,
        autoChannelNumber: (json['autoChannelNumber'] as num?)?.toInt() ?? 101,
        name: json['name'] as String? ?? 'Channel',
        logoUrl: json['logoUrl'] as String? ?? 'assets/images/tv-icon.png',
        streamUrl: json['streamUrl'] as String? ?? '',
        alternateStreams:
            (json['alternateStreams'] as List<dynamic>? ?? []).cast<String>(),
        category: json['category'] as String? ?? 'Entertainment',
        languages: (json['languages'] as List<dynamic>? ?? ['hin']).cast<String>(),
        isVerifiedHindi: json['isVerifiedHindi'] as bool? ?? true,
        isFavourite: json['isFavourite'] as bool? ?? false,
        isLocked: json['isLocked'] as bool? ?? false,
      );

  Channel copyWith({
    int? channelNumber,
    String? category,
    bool? isVerifiedHindi,
    bool? isFavourite,
    bool? isLocked,
  }) {
    return Channel(
      id: id,
      tvgId: tvgId,
      channelNumber: channelNumber ?? this.channelNumber,
      autoChannelNumber: autoChannelNumber,
      name: name,
      logoUrl: logoUrl,
      streamUrl: streamUrl,
      alternateStreams: alternateStreams,
      category: category ?? this.category,
      languages: languages,
      isVerifiedHindi: isVerifiedHindi ?? this.isVerifiedHindi,
      isFavourite: isFavourite ?? this.isFavourite,
      isLocked: isLocked ?? this.isLocked,
    );
  }
}
