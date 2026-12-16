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
