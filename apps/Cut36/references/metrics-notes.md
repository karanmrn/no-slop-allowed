# Instagram Reel metrics for discovery

A creator or business can inspect shares, comments and accounts reached for its own Reels in Instagram Insights. Access to those figures depends on the data source. In particular, a discovery engine cannot retrieve another Reel’s share count through Meta’s Business Discovery endpoint. [Instagram Business on Reel Insights][insights] · [Meta’s media field reference][media]

| Metric | What it measures | What a discovery engine can observe |
| --- | --- | --- |
| Shares | Sharing actions. Meta gives an aggregate without a breakdown by destination. | Business Discovery and hashtag endpoints omit `shares_count`. Record shares only when a source explicitly reports them. [Media reference][media] |
| Reposts | Use of Instagram’s repost feature on a public Reel. The original creator gets credit and the Reel can reach the reposter’s followers. | Meta marks `reposts_count` public for eligible media through Facebook Login and excludes hashtag queries. Keep reposts separate from shares. [Repost announcement][reposts] · [Media reference][media] |
| Views | Reel plays can include replays, so one person can generate several views. | Business Discovery’s `view_count` includes paid and organic views and can include Facebook views for a crossposted Reel. Preserve that scope when comparing Reels. [Meta’s definition of Reel views][views] · [Media reference][media] |
| Comments | `comments_count` counts comments and replies on the Reel. | Meta marks this field public. The broader `total_comments_count` can include comments on promotions and eligible Facebook crossposts. Compare like fields. [Media reference][media] |

**Ranking rule.** Store the field name, source and observation time with each count. Meta can omit fields when owners hide counts, and its media endpoint covers professional accounts. Store an omitted count as unknown. For a “most shared” ranking, compare only Reels with observed share counts and state that coverage. A repost leaderboard can use the independently observed repost field. [Media reference][media]

[insights]: https://business.facebook.com/business/news/instagram/introducing-instagram-reels-and-live-insights-tools?locale=en_GB
[media]: https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/v21.0/
[reposts]: https://about.fb.com/news/2025/08/new-instagram-features-help-you-connect/
[views]: https://developers.facebook.com/documentation/meta-content-library/content-library
